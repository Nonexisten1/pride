import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261209200000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`alter table portal_company add column inn text;`)
    this.addSql(`drop index if exists "IDX_portal_company_email_unique";`)
    this.addSql(`create unique index "IDX_portal_company_inn_unique" on portal_company (inn) where deleted_at is null;`)
    this.addSql(`create table portal_application (
      id text primary key, email text not null, inn text, full_name text not null,
      phone text not null, company_name text not null, position text not null,
      company_location text not null, callback_from timestamptz not null,
      callback_until timestamptz not null, callback_timezone text not null,
      status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
      company_id text references portal_company(id), reviewed jsonb, decided_by text,
      decided_at timestamptz, created_at timestamptz not null default now(),
      check (status != 'approved' or company_id is not null)
    );`)
    this.addSql(`create unique index portal_application_open_email on portal_application (email)
      where status in ('pending', 'approved');`)
    this.addSql(`create index portal_application_created on portal_application (created_at desc, id);`)
    this.addSql(`insert into portal_application (id, email, full_name, phone, company_name, position,
      company_location, callback_from, callback_until, callback_timezone, status, company_id,
      decided_by, decided_at, created_at)
      select 'pca_' || substring(id from 5), email, full_name, phone, company_name, position,
      company_location, callback_from, callback_until, callback_timezone, status,
      case when status = 'approved' then id end, decided_by,
      case when decided_by is not null then updated_at end, created_at
      from portal_company where deleted_at is null;`)
    this.addSql(`create table portal_admission_rate (id text primary key, hits integer not null, expires_at timestamptz not null);`)
  }
}
