import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261212210000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`alter table portal_mail_control add column heartbeat timestamptz`)
    this.addSql(`create table portal_mail_log (
      id uuid primary key, event text not null, email text not null, status text not null,
      created_at timestamptz not null, changed_at timestamptz not null default now()
    )`)
    this.addSql(`create index portal_mail_recent on portal_mail_log(created_at desc,id)`)
    this.addSql(`insert into portal_mail_log(id,event,email,status,created_at)
      select id,coalesce(event,'invitation'),email,status,created_at from portal_invitation_outbox`)
    this.addSql(`create function portal_track_mail() returns trigger language plpgsql as $$
      begin
        insert into portal_mail_log(id,event,email,status,created_at)
          values(new.id,coalesce(new.event,'invitation'),new.email,new.status,new.created_at)
          on conflict(id) do update set status=excluded.status,changed_at=now();
        return new;
      end $$`)
    this.addSql(`create trigger portal_track_mail after insert or update of status on portal_invitation_outbox
      for each row execute function portal_track_mail()`)
    this.addSql(`alter table portal_invitation_attempt add column reason text, drop constraint portal_invitation_attempt_delivery_id_fkey`)
    this.addSql(`alter table portal_chat_delivery drop constraint portal_chat_delivery_delivery_id_fkey`)
    this.addSql(`alter table portal_document_delivery drop constraint portal_document_delivery_delivery_id_fkey,
      add foreign key(delivery_id) references portal_mail_log(id)`)
  }
}
