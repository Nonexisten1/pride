import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261212160000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`alter table portal_order_request add column author_id text;`)
    this.addSql(`create table portal_subscription (
      owner_id text primary key, all_orders boolean not null, muted text[] not null
    )`)
    this.addSql(`alter table portal_invitation_outbox add column event text, add column owner_id text`)
    // Use the same eligibility query at enqueue and before every SMTP attempt.
    this.addSql(`create function portal_recipients(subject text, event_name text)
      returns table(owner_id text, email text, role text) language sql stable as $$
      with orders as (
        select o.*, a.id as active_author from portal_order_request o
        join portal_company c on c.id=o.company_id and c.status='approved' and c.deleted_at is null
        left join portal_company_member a on a.company_id=o.company_id and a.customer_id=o.author_id
          and a.deleted_at is null and a.disabled_at is null
        where o.id=subject and o.deleted_at is null
      )
      select m.id, m.email, 'customer' from orders o
      join portal_company_member m on m.company_id=o.company_id
      left join portal_subscription p on p.owner_id=m.id
      where m.deleted_at is null and m.disabled_at is null and m.customer_id is not null
        and (o.active_author is null or o.active_author=m.id or p.all_orders)
        and not (event_name = any(coalesce(p.muted,'{}')))
        and (event_name not in ('accepted','rejected') or m.customer_id is distinct from (o.proposal->>'decided_by'))
      union all
      select s.id, u.email, 'manager' from portal_staff_member s
      join "user" u on u.id=s.user_id and u.deleted_at is null
      left join portal_subscription p on p.owner_id=s.id
      where s.role='manager' and s.deleted_at is null and not (event_name = any(coalesce(p.muted,'{}')))
        and (event_name='application' or exists (select from orders o where event_name='submitted'
          or (event_name in ('accepted','rejected') and o.proposal->>'author_id'=s.user_id)))
    $$`)
    this.addSql(`create function portal_queue_event() returns trigger language plpgsql as $$
      declare kind text; recipient text; subject text := new.id;
      begin
        if tg_table_name='portal_order_request' then
          if tg_op='INSERT' then kind := 'submitted';
          elsif new.status is distinct from old.status then kind := new.status;
          elsif new.documents_sent_at is not null and old.documents_sent_at is null then kind := 'documents_sent';
          elsif (new.proposal->>'status') is distinct from (old.proposal->>'status') then
            kind := case when new.proposal->>'status'='pending' then 'proposal' else new.proposal->>'status' end;
          end if;
        elsif tg_table_name='portal_application' then
          if tg_op='INSERT' then kind := 'application';
          elsif new.status is distinct from old.status then kind := 'application_' || new.status;
          end if;
          recipient := new.email;
        elsif tg_table_name='provider_identity' then
          kind := 'password'; recipient := new.entity_id;
        else
          kind := 'disabled'; recipient := new.email;
        end if;
        if kind is null then return new; end if;
        if recipient is not null then
          insert into portal_invitation_outbox(id,role,email,invitation_id,event)
            values(gen_random_uuid(),'customer',recipient,subject,kind);
        end if;
        if recipient is null or kind='application' then
          insert into portal_invitation_outbox(id,role,email,invitation_id,event,owner_id)
            select gen_random_uuid(), r.role,r.email,subject,kind,r.owner_id from portal_recipients(subject,kind) r;
        end if;
        return new;
      end $$`)
    this.addSql(`create trigger portal_order_mail after insert or update of status,proposal,documents_sent_at on portal_order_request
      for each row execute function portal_queue_event()`)
    this.addSql(`create trigger portal_application_mail after insert or update of status on portal_application
      for each row execute function portal_queue_event()`)
    this.addSql(`create trigger portal_disable_mail after update of disabled_at on portal_company_member
      for each row when (old.disabled_at is null and new.disabled_at is not null and new.customer_id is not null)
      execute function portal_queue_event()`)
    this.addSql(`create trigger portal_password_mail after update of provider_metadata on provider_identity
      for each row when (new.provider='emailpass' and old.provider_metadata->>'password' is not null and
        (old.provider_metadata->>'password') is distinct from (new.provider_metadata->>'password'))
      execute function portal_queue_event()`)
  }
}
