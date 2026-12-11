import { InjectTransactionManager, MedusaContext, MedusaService } from "@medusajs/framework/utils"
import type { Context } from "@medusajs/framework/types"
import CompanyMember from "./models/company-member"
import Company from "./models/company"
import StaffInvitation from "./models/staff-invitation"
import StaffMember from "./models/staff-member"
import OrderRequest from "./models/order-request"
import ChatMessage from "./models/chat-message"

export default class AdmissionService extends MedusaService({ Company, CompanyMember, StaffMember, StaffInvitation, OrderRequest, ChatMessage }) {
  @InjectTransactionManager()
  async createCartOrder(memberId: string, cart: Record<string, unknown>, order: {
    company_id: string; request_id: string; items: Record<string, unknown>; total_kopecks: number
  }, @MedusaContext() context: Context = {}) {
    const created = await this.createOrderRequests(order, context)
    await this.updateCompanyMembers({ id: memberId, cart_state: cart }, context)
    return created
  }
}
