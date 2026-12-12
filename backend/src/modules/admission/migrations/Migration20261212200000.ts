import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261212200000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`create unique index portal_document_order_company on portal_order_request(id,company_id)`)
    this.addSql(`create table portal_document (
      id uuid primary key, company_id text not null references portal_company(id), order_id text,
      category text not null, number text, document_date date, comment text,
      version integer not null default 1 check (version > 0), cancelled boolean not null default false,
      created_by text not null, created_at timestamptz not null default now(),
      foreign key(order_id,company_id) references portal_order_request(id,company_id)
    )`)
    this.addSql(`create index portal_document_list on portal_document(company_id,created_at desc)`)
    this.addSql(`create table portal_document_version (
      document_id uuid references portal_document(id), version integer check (version > 0),
      file jsonb not null, actor_id text not null, created_at timestamptz not null default now(),
      message_id text, attachment_index integer check (attachment_index >= 0),
      check ((message_id is null) = (attachment_index is null)),
      primary key(document_id,version), unique(message_id,attachment_index)
    )`)
    this.addSql(`create view portal_obsolete_attachment as
      select v.message_id,v.attachment_index from portal_document_version v
      join portal_document d on d.id=v.document_id
      where v.message_id is not null and (d.cancelled or d.version<>v.version)`)
    this.addSql(`create table portal_document_change (
      id uuid primary key, document_id uuid not null, version integer not null, actor_id text not null,
      action text not null, details jsonb not null, created_at timestamptz not null default now(),
      foreign key(document_id,version) references portal_document_version
    )`)
    this.addSql(`create table portal_document_delivery (
      id uuid primary key, document_id uuid not null, version integer not null, owner_id text not null,
      actor_id text not null, created_at timestamptz not null default now(),
      method text not null check (method in ('manual','chat','automatic','cancel')),
      delivery_id uuid references portal_invitation_outbox(id) on delete set null,
      foreign key(document_id,version) references portal_document_version
    )`)
    this.addSql(`create index portal_document_recipients on portal_document_delivery(document_id,version)`)
    this.addSql(`create index portal_document_mail on portal_document_delivery(delivery_id)`)
  }
}
