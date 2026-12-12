import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261212120000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`create table portal_mail_control (
      singleton boolean primary key default true check (singleton), paused boolean not null,
      approved_table oid not null
    )`)
    this.addSql(`insert into portal_mail_control (paused, approved_table) values (false, 'portal_mail_control'::regclass)`)
    this.addSql(`create table portal_invitation_outbox (
      id uuid primary key, role text not null check (role in ('manager','customer')),
      invitation_id text not null, email text not null,
      status text not null default 'pending' check (status in
        ('pending','processing','sent','cancelled','retrying','failed','unknown')),
      attempts integer not null default 0, next_at timestamptz not null default now(),
      started_at timestamptz, created_at timestamptz not null default now()
    )`)
    this.addSql(`create index portal_invitation_due on portal_invitation_outbox(next_at)
      where status in ('pending','retrying')`)
    this.addSql(`create table portal_invitation_attempt (
      delivery_id uuid references portal_invitation_outbox on delete cascade,
      attempt integer, status text not null, started_at timestamptz not null default now(),
      primary key(delivery_id, attempt)
    )`)
  }
}
