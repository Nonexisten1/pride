import { InjectTransactionManager, MedusaContext, MedusaService } from "@medusajs/framework/utils"
import type { Context } from "@medusajs/framework/types"
import CompanyMember from "./models/company-member"
import Company from "./models/company"
import StaffInvitation from "./models/staff-invitation"
import StaffMember from "./models/staff-member"
import OrderRequest from "./models/order-request"
import ChatMessage from "./models/chat-message"

type CartManager = { execute: (sql: string, params: unknown[]) => Promise<{ id: string }[]> }

export default class AdmissionService extends MedusaService({ Company, CompanyMember, StaffMember, StaffInvitation, OrderRequest, ChatMessage }) {
  @InjectTransactionManager()
  async withInvitationOutbox<T>(save: (context: Context<CartManager>) => Promise<T>,
    @MedusaContext() context: Context<CartManager> = {}) {
    return save(context)
  }

  @InjectTransactionManager()
  async saveCartState(memberId: string, revision: string | null, cart: Record<string, unknown>,
    @MedusaContext() context: Context<CartManager> = {}) {
    const rows = await context.transactionManager!.execute(`
      update portal_company_member set cart_state = ?::jsonb, updated_at = now()
      where id = ? and disabled_at is null and deleted_at is null
        and cart_state->>'revision' is not distinct from ?::text
      returning id`, [JSON.stringify(cart), memberId, revision])
    return rows.length === 1
  }

  @InjectTransactionManager()
  async createCartOrder(memberId: string, revision: string, cart: Record<string, unknown>, order: {
    company_id: string; request_id: string; items: Record<string, unknown>; total_kopecks: number
  }, @MedusaContext() context: Context<CartManager> = {}) {
    if (!await this.saveCartState(memberId, revision, cart, context)) return null
    return this.createOrderRequests(order, context)
  }
}
