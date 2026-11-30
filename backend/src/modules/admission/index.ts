import { Module } from "@medusajs/framework/utils"
import AdmissionService from "./service"

export const ADMISSION_MODULE = "admission"
export default Module(ADMISSION_MODULE, { service: AdmissionService })
