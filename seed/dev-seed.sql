-- Local-only sample data for `wrangler dev --local`. Mirrors the shapes the CMS
-- writes via cms/src/publish/d1.ts. Safe to re-run (DELETE-then-INSERT).
DELETE FROM live_page_tags;
DELETE FROM live_pages;
DELETE FROM live_tags;

INSERT INTO live_pages (id, uuid, name, slug, weight, start, end, timezone, page_type, lect, page_id, creator, editors) VALUES
  (1001, 'aaaaaaaa-1111-4aaa-8aaa-aaaaaaaaaaaa', 'Hello World', 'hello-world', 1, NULL, NULL, NULL, 'article',
   '{"_type":"article","name":{"en":"Hello World"},"summary":{"en":"The first published page."},"body":{"en":"Welcome to the public site.\nIt renders content published by the CMS."},"_blocks":[{"_type":"text","_weight":0,"heading":{"en":"A section"},"body":{"en":"Blocks render in weight order."}}]}',
   501, 1, NULL),
  (1002, 'bbbbbbbb-2222-4bbb-8bbb-bbbbbbbbbbbb', 'Spring Meetup', 'spring-meetup', 2, NULL, NULL, '+0800', 'event',
   '{"_type":"event","name":{"en":"Spring Meetup"},"summary":{"en":"An event page that is currently live."},"body":{"en":"Join us."}}',
   502, 1, NULL),
  (1003, 'cccccccc-3333-4ccc-8ccc-cccccccccccc', 'Future Launch', 'future-launch', 3, '2099-01-01 09:00:00', NULL, '+0800', 'event',
   '{"_type":"event","name":{"en":"Future Launch"},"summary":{"en":"Scheduled to appear in the year 2099."}}',
   503, 1, NULL),
  (1004, 'dddddddd-4444-4ddd-8ddd-dddddddddddd', 'Expired Promo', 'expired-promo', 4, NULL, '2000-01-01 00:00:00', '+0800', 'article',
   '{"_type":"article","name":{"en":"Expired Promo"},"summary":{"en":"Window ended in the past; should be hidden."}}',
   504, 1, NULL);

INSERT INTO live_tags (tag_id, slug, name, weight) VALUES
  (42, 'news', 'News', 1),
  (43, 'events', 'Events', 2);

INSERT INTO live_page_tags (uuid, page_id, tag_id, weight) VALUES
  ('11111111-aaaa-4aaa-8aaa-111111111111', 1001, 42, 1),
  ('22222222-bbbb-4bbb-8bbb-222222222222', 1002, 43, 1);
