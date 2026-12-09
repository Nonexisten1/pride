import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261209180000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`create table portal_password_request_rate (id text primary key, hits integer not null, expires_at timestamptz not null);`)
    this.addSql(`delete from auth_password_reset_token;`)
    this.addSql(`create function portal_advance_password_generation() returns trigger language plpgsql as $$
      begin
        update auth_identity set app_metadata = coalesce(app_metadata, '{}'::jsonb) ||
          jsonb_build_object('pride_password_generation', gen_random_uuid()::text)
        where id = new.auth_identity_id;
        delete from auth_password_reset_token where provider_identity_id = new.id;
        return new;
      end;
    $$;`)
    this.addSql(`create trigger portal_password_changed after update of provider_metadata on provider_identity
      for each row when (new.provider = 'emailpass' and
        (old.provider_metadata ->> 'password') is distinct from (new.provider_metadata ->> 'password'))
      execute function portal_advance_password_generation();`)
  }

  override async down(): Promise<void> {
    this.addSql(`drop table portal_password_request_rate;`)
    this.addSql(`drop trigger portal_password_changed on provider_identity;`)
    this.addSql(`drop function portal_advance_password_generation();`)
  }
}
