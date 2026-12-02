import { MedusaService } from "@medusajs/framework/utils"
import CompanyMember from "./models/company-member"
import Company from "./models/company"
import StaffInvitation from "./models/staff-invitation"
import StaffMember from "./models/staff-member"
import OrderRequest from "./models/order-request"
import ChatMessage from "./models/chat-message"

export default class AdmissionService extends MedusaService({ Company, CompanyMember, StaffMember, StaffInvitation, OrderRequest, ChatMessage }) {}
