-- Run in the Supabase SQL Editor with a database owner account.
-- Existing app registrations use UUID text IDs and were saved only in rental_items.
INSERT INTO public.lab_items (
  id,
  owner_id,
  item_name,
  category,
  condition,
  daily_price,
  description,
  image_url
)
SELECT
  CASE
    WHEN r.item_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN r.item_id::uuid
  END,
  r.user_id,
  r.item_name,
  CASE r.category_id
    WHEN 'TOOL' THEN '공구'
    WHEN 'CAMPING' THEN '캠핑·레저'
    WHEN 'HOME' THEN '생활용품'
    WHEN 'ETC' THEN '기타'
    WHEN 'APPLIANCE' THEN '기타'
    WHEN 'ELECTRONICS' THEN '기타'
    WHEN '공구' THEN '공구'
    WHEN '캠핑' THEN '캠핑·레저'
    WHEN '캠핑·레저' THEN '캠핑·레저'
    WHEN '생활' THEN '생활용품'
    WHEN '생활용품' THEN '생활용품'
    WHEN '가전' THEN '기타'
    WHEN '전자기기' THEN '기타'
    WHEN '기타' THEN '기타'
    ELSE '기타'
  END,
  r.condition,
  r.daily_price,
  r.description,
  r.image_url
FROM public.rental_items AS r
WHERE r.user_id IS NOT NULL
  AND r.item_name IS NOT NULL
  AND r.category_id IS NOT NULL
  AND r.condition IS NOT NULL
  AND r.daily_price IS NOT NULL
  AND r.description IS NOT NULL
  AND r.item_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  AND NOT EXISTS (
    SELECT 1
    FROM public.lab_items AS existing
    WHERE existing.id = CASE
      WHEN r.item_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        THEN r.item_id::uuid
    END
  )
ON CONFLICT (id) DO NOTHING;
