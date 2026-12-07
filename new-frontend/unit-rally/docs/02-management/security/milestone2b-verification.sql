-- READ ONLY. Operator supplies BEGIN READ ONLY / ROLLBACK on the verified direct URL.
SELECT current_database(),current_user,session_user,current_setting('server_version'),
 current_setting('neon.project_id',true) AS project,current_setting('neon.branch_id',true) AS branch;
SELECT rolname,rolcanlogin,rolsuper,rolbypassrls,rolinherit,rolcreatedb,rolcreaterole,rolreplication
 FROM pg_roles ORDER BY rolname;
SELECT r.rolname AS role,m.rolname AS member,g.rolname AS grantor,a.admin_option,a.inherit_option,a.set_option
 FROM pg_auth_members a JOIN pg_roles r ON r.oid=a.roleid JOIN pg_roles m ON m.oid=a.member JOIN pg_roles g ON g.oid=a.grantor ORDER BY 1,2,3;
SELECT n.nspname,pg_get_userbyid(n.nspowner) AS owner,n.nspacl FROM pg_namespace n
 WHERE n.nspname IN ('public','drizzle','unitrally_auth','unitrally_extensions','unitrally_security','unitrally_crypto') ORDER BY 1;
SELECT n.nspname,c.relname,c.relrowsecurity,c.relforcerowsecurity,pg_get_userbyid(c.relowner),c.relacl
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','drizzle','unitrally_auth','unitrally_security') AND c.relkind IN ('r','S') ORDER BY 1,2;
SELECT * FROM pg_policies WHERE schemaname IN ('public','unitrally_auth','unitrally_security') ORDER BY schemaname,tablename,policyname;
SELECT e.extname,e.extversion,n.nspname,pg_get_userbyid(e.extowner) FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace;
SELECT name,version,superuser,trusted FROM pg_available_extension_versions WHERE name='pgcrypto' AND version='1.4';
SELECT r.rolname,coalesce(n.nspname,'global') AS schema,d.defaclobjtype,d.defaclacl
 FROM pg_default_acl d JOIN pg_roles r ON r.oid=d.defaclrole LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace ORDER BY 1,2,3;
SELECT datacl,pg_get_userbyid(datdba) FROM pg_database WHERE datname=current_database();
SELECT rolname,has_database_privilege(oid,current_database(),'TEMP') AS effective_temp FROM pg_roles ORDER BY rolname;
SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY created_at;
-- NEVER SELECT context_keys.secret, Auth tokens/passwords or URLs in verification.
