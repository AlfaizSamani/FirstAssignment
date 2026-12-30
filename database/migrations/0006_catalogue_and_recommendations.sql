-- 0006_catalogue_and_recommendations.sql — catalogue search and explainable recommendations.

-- Customer catalogue search. SECURITY INVOKER: Row Level Security still applies, and the
-- query additionally hard-filters is_active so admins browsing the shop see what customers see.
-- No dynamic SQL: every input is a bound parameter, sort is a whitelist, paging is clamped.
create or replace function public.search_products(
  p_search text default null,
  p_category text default null,
  p_tags text[] default null,
  p_min_price_paise integer default null,
  p_max_price_paise integer default null,
  p_sort text default 'newest',
  p_page integer default 1,
  p_page_size integer default 12
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_term text := nullif(left(btrim(coalesce(p_search, '')), 100), '');
  v_like text;
  v_category text := nullif(left(btrim(coalesce(p_category, '')), 80), '');
  v_tags text[];
  v_sort text := case when p_sort in ('newest', 'price_asc', 'price_desc', 'popular') then p_sort else 'newest' end;
  v_size integer := least(greatest(coalesce(p_page_size, 12), 1), 48);
  v_page integer := least(greatest(coalesce(p_page, 1), 1), 10000);
  v_min integer := case when p_min_price_paise is not null and p_min_price_paise >= 0 then p_min_price_paise end;
  v_max integer := case when p_max_price_paise is not null and p_max_price_paise >= 0 then p_max_price_paise end;
  v_result jsonb;
begin
  if v_term is not null then
    -- escape LIKE wildcards so user input is matched literally
    v_like := '%' || replace(replace(replace(v_term, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  if p_tags is not null and cardinality(p_tags) > 0 then
    select array_agg(distinct left(t, 60)) into v_tags
    from unnest(p_tags[1:10]) as t where t is not null and t <> '';
  end if;

  with filtered as (
    select p.id, p.name, p.slug, p.sku, p.description, p.price_paise, p.original_price_paise,
           p.inventory_quantity, p.image_path, p.purchase_count, p.created_at,
           c.name as category_name, c.slug as category_slug
    from public.products p
    left join public.categories c on c.id = p.category_id
    where p.is_active
      and (v_like is null or p.name ilike v_like or p.description ilike v_like or p.sku ilike v_like)
      and (v_category is null or c.slug = v_category)
      and (v_tags is null or exists (
            select 1 from public.product_tags pt
            join public.tags t on t.id = pt.tag_id
            where pt.product_id = p.id and t.slug = any (v_tags)))
      and (v_min is null or p.price_paise >= v_min)
      and (v_max is null or p.price_paise <= v_max)
  ),
  page as (
    select f.*
    from filtered f
    order by
      case when v_sort = 'price_asc' then f.price_paise end asc,
      case when v_sort = 'price_desc' then f.price_paise end desc,
      case when v_sort = 'popular' then f.purchase_count end desc,
      f.created_at desc, f.id
    limit v_size offset (v_page - 1) * v_size
  )
  select jsonb_build_object(
    'total', (select count(*) from filtered),
    'page', v_page,
    'page_size', v_size,
    'sort', v_sort,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', pg.id, 'name', pg.name, 'slug', pg.slug, 'sku', pg.sku,
        'price_paise', pg.price_paise, 'original_price_paise', pg.original_price_paise,
        'in_stock', pg.inventory_quantity > 0, 'image_path', pg.image_path,
        'category_name', pg.category_name, 'category_slug', pg.category_slug
      ) order by
        case when v_sort = 'price_asc' then pg.price_paise end asc,
        case when v_sort = 'price_desc' then pg.price_paise end desc,
        case when v_sort = 'popular' then pg.purchase_count end desc,
        pg.created_at desc, pg.id)
      from page pg), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

-- One active product with its category and tags (null when missing or inactive).
create or replace function public.product_get(p_slug text)
returns jsonb
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'id', p.id, 'name', p.name, 'slug', p.slug, 'sku', p.sku, 'description', p.description,
    'price_paise', p.price_paise, 'original_price_paise', p.original_price_paise,
    'inventory_quantity', p.inventory_quantity, 'image_path', p.image_path,
    'category_name', c.name, 'category_slug', c.slug,
    'tags', coalesce((
      select jsonb_agg(jsonb_build_object('name', t.name, 'slug', t.slug) order by t.name)
      from public.product_tags pt join public.tags t on t.id = pt.tag_id
      where pt.product_id = p.id), '[]'::jsonb)
  )
  from public.products p
  left join public.categories c on c.id = p.category_id
  where p.slug = left(p_slug, 160) and p.is_active
$$;

-- Rule-based, explainable recommendations. Weights live in store_settings.
--   same category            +rec_weight_same_category
--   each shared tag          +rec_weight_shared_tag, capped at rec_max_tag_score
--   price within 10/20/35 %  +rec_price_within_10 / _20 / _35   (one band only)
--   popularity               0..rec_weight_popularity_max, proportional to units sold
--   recent purchases         0..rec_weight_recent_max, proportional to units sold in rec_recent_days
-- Excludes the product itself, inactive and out-of-stock products. Products with no
-- similarity are used only as a "popular" fallback to fill the list.
-- SECURITY DEFINER because it aggregates purchase events, which customers cannot read;
-- it only ever returns public fields of active products.
create or replace function public.get_recommendations(p_product_id uuid, p_limit integer default null)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with s as (
    select * from public.store_settings
  ),
  base as (
    select p.id, p.category_id, p.price_paise
    from public.products p where p.id = p_product_id
  ),
  base_tags as (
    select tag_id from public.product_tags where product_id = p_product_id
  ),
  recent as (
    select e.product_id, count(*)::numeric as units
    from public.product_events e, s
    where e.event_type = 'purchase' and e.created_at > now() - make_interval(days => s.rec_recent_days)
    group by e.product_id
  ),
  cand as (
    select p.id, p.slug, p.name, p.price_paise, p.original_price_paise, p.image_path,
           p.purchase_count, p.created_at, c.name as category_name,
           (b.category_id is not null and p.category_id = b.category_id) as same_category,
           (select count(*) from public.product_tags pt
             where pt.product_id = p.id and pt.tag_id in (select tag_id from base_tags)) as shared_tags,
           case when b.price_paise > 0
                then abs(p.price_paise - b.price_paise)::numeric / b.price_paise end as price_diff,
           coalesce(r.units, 0) as recent_units
    from public.products p
    left join base b on true
    left join public.categories c on c.id = p.category_id
    left join recent r on r.product_id = p.id
    where p.is_active and p.inventory_quantity > 0 and p.id <> p_product_id
  ),
  maxes as (
    select greatest(max(purchase_count), 1)::numeric as max_pop,
           greatest(max(recent_units), 1)::numeric as max_recent
    from cand
  ),
  scored as (
    select cand.*,
      case when same_category then s.rec_weight_same_category else 0 end as category_points,
      least(shared_tags * s.rec_weight_shared_tag, s.rec_max_tag_score) as tag_points,
      case
        when price_diff is null then 0
        when price_diff <= 0.10 then s.rec_price_within_10
        when price_diff <= 0.20 then s.rec_price_within_20
        when price_diff <= 0.35 then s.rec_price_within_35
        else 0
      end as price_points,
      round(s.rec_weight_popularity_max * purchase_count / m.max_pop, 2) as popularity_points,
      round(s.rec_weight_recent_max * recent_units / m.max_recent, 2) as recent_points
    from cand, s, maxes m
  ),
  ranked as (
    select scored.*,
      (category_points + tag_points + price_points) as match_points,
      (category_points + tag_points + price_points + popularity_points + recent_points) as score
    from scored
    order by (category_points + tag_points + price_points) > 0 desc,
             (category_points + tag_points + price_points + popularity_points + recent_points) desc,
             purchase_count desc, created_at desc, id
    limit least(greatest(coalesce(p_limit, (select rec_default_limit from s)), 1), 12)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'slug', slug, 'name', name, 'price_paise', price_paise,
    'original_price_paise', original_price_paise, 'image_path', image_path,
    'category_name', category_name,
    'score', score,
    'is_fallback', match_points = 0,
    'reasons', (
      select coalesce(jsonb_agg(x.reason), '[]'::jsonb) from (
        select jsonb_build_object('rule', 'same_category', 'points', category_points, 'detail', 'Same category') as reason
          where category_points > 0
        union all
        select jsonb_build_object('rule', 'shared_tags', 'points', tag_points,
          'detail', shared_tags || case when shared_tags = 1 then ' shared tag' else ' shared tags' end)
          where tag_points > 0
        union all
        select jsonb_build_object('rule', 'price_similarity', 'points', price_points,
          'detail', 'Price within ' || case when price_diff <= 0.10 then '10' when price_diff <= 0.20 then '20' else '35' end || '%')
          where price_points > 0
        union all
        select jsonb_build_object('rule', 'popularity', 'points', popularity_points, 'detail', 'Popular with customers')
          where popularity_points > 0
        union all
        select jsonb_build_object('rule', 'recent_purchases', 'points', recent_points, 'detail', 'Bought recently')
          where recent_points > 0
      ) x)
  ) order by match_points > 0 desc, score desc, purchase_count desc, created_at desc, id), '[]'::jsonb)
  from ranked
$$;

-- Replace a product's tags in one transaction. SECURITY INVOKER: RLS on product_tags
-- (admin only) decides whether the caller may do this.
create or replace function public.admin_set_product_tags(p_product_id uuid, p_tag_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  delete from public.product_tags
  where product_id = p_product_id and not (tag_id = any (coalesce(p_tag_ids, '{}')));
  insert into public.product_tags (product_id, tag_id)
  select p_product_id, t from unnest(coalesce(p_tag_ids, '{}')) as t
  on conflict do nothing;
end;
$$;

revoke execute on function public.search_products(text, text, text[], integer, integer, text, integer, integer) from public;
revoke execute on function public.product_get(text) from public;
revoke execute on function public.get_recommendations(uuid, integer) from public;
revoke execute on function public.admin_set_product_tags(uuid, uuid[]) from public, anon;
grant execute on function public.search_products(text, text, text[], integer, integer, text, integer, integer) to anon, authenticated, service_role;
grant execute on function public.product_get(text) to anon, authenticated, service_role;
grant execute on function public.get_recommendations(uuid, integer) to anon, authenticated, service_role;
grant execute on function public.admin_set_product_tags(uuid, uuid[]) to authenticated, service_role;
