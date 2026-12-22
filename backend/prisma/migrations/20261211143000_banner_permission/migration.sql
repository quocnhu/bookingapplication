-- Dedicated permission for the Website Banners admin page. Previously banner
-- management reused company.update; grant the new permission to every role and
-- user that already had company.update so nobody loses access on deploy.
INSERT INTO "Permission" ("id", "code", "name", "group")
VALUES (
  gen_random_uuid()::text,
  'banner.manage',
  'Manage website banners',
  'Company'
)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT rp."roleId", p."id"
FROM "RolePermission" rp
JOIN "Permission" previous ON previous."id" = rp."permissionId"
CROSS JOIN "Permission" p
WHERE previous."code" = 'company.update'
  AND p."code" = 'banner.manage'
ON CONFLICT DO NOTHING;

INSERT INTO "UserPermission" ("userId", "permissionId")
SELECT up."userId", p."id"
FROM "UserPermission" up
JOIN "Permission" previous ON previous."id" = up."permissionId"
CROSS JOIN "Permission" p
WHERE previous."code" = 'company.update'
  AND p."code" = 'banner.manage'
ON CONFLICT DO NOTHING;
