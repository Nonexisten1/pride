import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261212180000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`alter table portal_chat_message add column copy_to jsonb`)
    this.addSql(`create table portal_chat_delivery (
      message_id text not null, owner_id text not null, actor_id text not null, thread_id text not null,
      delivery_id uuid references portal_invitation_outbox(id) on delete cascade,
      copy_request uuid, copied_by text,
      unique nulls not distinct (message_id, owner_id, copy_request)
    )`)
    this.addSql(`create index portal_chat_pending on portal_chat_delivery(owner_id,thread_id) where delivery_id is null`)
    this.addSql(`create index portal_chat_delivery_lookup on portal_chat_delivery(delivery_id)`)
    this.addSql(`create view portal_chat_audience as
      select m.id owner_id, m.customer_id actor_id, m.email, m.company_id, 'customer' role,
        coalesce(p.muted,'{}') muted, coalesce(p.all_orders,false) all_orders
      from portal_company_member m join portal_company c on c.id=m.company_id
      left join portal_subscription p on p.owner_id=m.id
      where m.deleted_at is null and m.disabled_at is null and m.customer_id is not null
        and c.status='approved' and c.deleted_at is null
      union all
      select s.id, s.user_id, u.email, null, 'manager', coalesce(p.muted,'{}'),true
      from portal_staff_member s join "user" u on u.id=s.user_id and u.deleted_at is null
      left join portal_subscription p on p.owner_id=s.id where s.role='manager' and s.deleted_at is null`)
    this.addSql(`create view portal_chat_targets as
      select m.id message_id, a.owner_id, a.actor_id, a.email, a.role, coalesce(m.order_id,m.company_id) thread_id
      from portal_chat_message m join portal_company c on m.company_id=c.id and c.status='approved' and c.deleted_at is null
      join portal_chat_audience a on (a.company_id=m.company_id or a.role='manager') and a.actor_id<>m.actor_id
      left join portal_order_request o on o.id=m.order_id and o.company_id=m.company_id
      where m.deleted_at is null and not (case when m.order_id is null then 'chat' else 'order_chat' end = any(a.muted))
      and (m.order_id is null or (a.role='customer' and (a.all_orders or a.actor_id=o.author_id or not exists (
        select from portal_chat_audience b where b.company_id=m.company_id and b.actor_id=o.author_id)))
        or (a.role='manager' and not exists (
          select from portal_chat_message h join portal_chat_audience b on b.actor_id=h.actor_id and b.role='manager'
          where h.order_id=m.order_id and h.deleted_at is null and h.sender_type='manager'
          group by h.order_id having not bool_or(h.actor_id=a.actor_id))))
      and (a.role='customer' or m.sender_type='customer')`)
    this.addSql(`create function portal_prepare_digest() returns trigger language plpgsql as $$
      begin
        insert into portal_chat_delivery(message_id,owner_id,actor_id,thread_id)
          select message_id,owner_id,actor_id,thread_id from portal_chat_targets where message_id=new.id;
        if new.sender_type='manager' and new.copy_to is not null then
          with queued as (
            insert into portal_invitation_outbox(id,role,email,invitation_id,event,owner_id)
              select gen_random_uuid(),'customer',a.email,new.id,'copy',a.owner_id from portal_chat_audience a
              where a.company_id=new.company_id and jsonb_exists(new.copy_to,a.owner_id) returning id,owner_id
          ) insert into portal_chat_delivery(message_id,owner_id,actor_id,thread_id,delivery_id,copy_request,copied_by)
              select new.id,q.owner_id,a.actor_id,coalesce(new.order_id,new.company_id),q.id,new.request_id::uuid,new.actor_id
              from queued q join portal_chat_audience a on a.owner_id=q.owner_id;
          delete from portal_chat_delivery where message_id=new.id and delivery_id is null and jsonb_exists(new.copy_to,owner_id);
        end if;
        return new;
      end $$`)
    this.addSql(`create trigger portal_chat_schedule after insert on portal_chat_message
      for each row execute function portal_prepare_digest()`)
    this.addSql(`create function portal_drop_read_digest() returns trigger language plpgsql as $$
      begin
        delete from portal_chat_delivery where actor_id=new.actor_id and message_id=new.message_id and delivery_id is null;
        return new;
      end $$`)
    this.addSql(`create trigger portal_chat_clear after insert on portal_chat_read
      for each row execute function portal_drop_read_digest()`)
  }
}
