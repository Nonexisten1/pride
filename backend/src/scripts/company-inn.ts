import type { ExecArgs } from "@medusajs/framework/types"
import { validInn } from "../lib/inn.cjs"
import { portalDb } from "../lib/portal-db"

export default async function assignCompanyInn({ container }: ExecArgs) {
  const { COMPANY_ID: id, COMPANY_INN: inn } = process.env
  if (!id || !/^pco_[a-z0-9]+$/i.test(id) || !inn || !validInn(inn)) {
    throw new Error("Set COMPANY_ID and a valid COMPANY_INN")
  }
  const db = portalDb(container)
  const updated = await db("portal_company").where({ id, deleted_at: null, status: "approved" })
    .andWhere(query => query.whereNull("inn").orWhere({ inn }))
    .update({ inn, updated_at: db.fn.now() })
  if (!updated) throw new Error("Approved company not found or an INN is already assigned")
  console.log("Company INN recorded without changing the cabinet ID")
}
