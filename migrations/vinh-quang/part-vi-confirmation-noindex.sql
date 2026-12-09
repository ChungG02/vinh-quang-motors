-- Existing SEO record confirmed via MCP (locale vi). Changes only the noindex flag.
UPDATE _emdash_seo
SET seo_no_index = 1, updated_at = datetime('now')
WHERE collection = 'pages' AND content_id IN (
  SELECT id FROM ec_pages WHERE slug = 'da-gui-cau-hoi-thanh-cong' AND locale = 'vi'
);
