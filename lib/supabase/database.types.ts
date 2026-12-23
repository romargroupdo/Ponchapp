
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "attendance_days": {
                  Row: {
                    "branch_id": string,"company_id": string,"computed_at": string,"early_leave_min": number,"employee_id": string,"first_in": string | null,"holiday_id": string | null,"holiday_min": number,"id": string,"issues": (string)[],"last_out": string | null,"late_min": number,"leave_id": string | null,"locked": boolean,"lunch_min": number,"night_min": number,"ot_tier1_min": number,"ot_tier2_min": number,"payroll_run_id": string | null,"regular_min": number,"rest_day_min": number,"scheduled_min": number,"shift_id": string | null,"status": Database["public"]['Enums']["day_status"],"work_date": string,"worked_min": number
                  }
                  ComputedFields: never
                  Insert: {
                    "branch_id": string,"company_id": string,"computed_at"?: string,"early_leave_min"?: number,"employee_id": string,"first_in"?: string | null,"holiday_id"?: string | null,"holiday_min"?: number,"id"?: string,"issues"?: (string)[],"last_out"?: string | null,"late_min"?: number,"leave_id"?: string | null,"locked"?: boolean,"lunch_min"?: number,"night_min"?: number,"ot_tier1_min"?: number,"ot_tier2_min"?: number,"payroll_run_id"?: string | null,"regular_min"?: number,"rest_day_min"?: number,"scheduled_min"?: number,"shift_id"?: string | null,"status": Database["public"]['Enums']["day_status"],"work_date": string,"worked_min"?: number
                  }
                  Update: {
                    "branch_id"?: string,"company_id"?: string,"computed_at"?: string,"early_leave_min"?: number,"employee_id"?: string,"first_in"?: string | null,"holiday_id"?: string | null,"holiday_min"?: number,"id"?: string,"issues"?: (string)[],"last_out"?: string | null,"late_min"?: number,"leave_id"?: string | null,"locked"?: boolean,"lunch_min"?: number,"night_min"?: number,"ot_tier1_min"?: number,"ot_tier2_min"?: number,"payroll_run_id"?: string | null,"regular_min"?: number,"rest_day_min"?: number,"scheduled_min"?: number,"shift_id"?: string | null,"status"?: Database["public"]['Enums']["day_status"],"work_date"?: string,"worked_min"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "attendance_days_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attendance_days_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attendance_days_employee_id_fkey"
      columns: ["employee_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attendance_days_holiday_id_fkey"
      columns: ["holiday_id"]
isOneToOne: false
      referencedRelation: "holidays"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attendance_days_leave_id_fkey"
      columns: ["leave_id"]
isOneToOne: false
      referencedRelation: "leaves"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attendance_days_payroll_run_id_fkey"
      columns: ["payroll_run_id"]
isOneToOne: false
      referencedRelation: "payroll_runs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attendance_days_shift_id_fkey"
      columns: ["shift_id"]
isOneToOne: false
      referencedRelation: "shifts"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"actor_kind": string,"changed_fields": (string)[] | null,"company_id": string | null,"created_at": string,"id": number,"new_data": Json | null,"old_data": Json | null,"reason": string | null,"record_id": string,"table_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"actor_kind"?: string,"changed_fields"?: (string)[] | null,"company_id"?: string | null,"created_at"?: string,"id"?: never,"new_data"?: Json | null,"old_data"?: Json | null,"reason"?: string | null,"record_id": string,"table_name": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"actor_kind"?: string,"changed_fields"?: (string)[] | null,"company_id"?: string | null,"created_at"?: string,"id"?: never,"new_data"?: Json | null,"old_data"?: Json | null,"reason"?: string | null,"record_id"?: string,"table_name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_log_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"banks": {
                  Row: {
                    "code": string | null,"id": number,"name": string,"swift": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "code"?: string | null,"id"?: never,"name": string,"swift"?: string | null
                  }
                  Update: {
                    "code"?: string | null,"id"?: never,"name"?: string,"swift"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"biometric_consents": {
                  Row: {
                    "accepted_at": string,"company_id": string,"consent_text_id": string,"consent_text_sha256": string,"device_info": string | null,"employee_id": string,"id": string,"recorded_by": string | null,"revoke_reason": string | null,"revoked_at": string | null,"revoked_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string,"company_id": string,"consent_text_id": string,"consent_text_sha256": string,"device_info"?: string | null,"employee_id": string,"id"?: string,"recorded_by"?: string | null,"revoke_reason"?: string | null,"revoked_at"?: string | null,"revoked_by"?: string | null
                  }
                  Update: {
                    "accepted_at"?: string,"company_id"?: string,"consent_text_id"?: string,"consent_text_sha256"?: string,"device_info"?: string | null,"employee_id"?: string,"id"?: string,"recorded_by"?: string | null,"revoke_reason"?: string | null,"revoked_at"?: string | null,"revoked_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "biometric_consents_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "biometric_consents_consent_text_id_fkey"
      columns: ["consent_text_id"]
isOneToOne: false
      referencedRelation: "consent_texts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "biometric_consents_employee_id_fkey"
      columns: ["employee_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id"]
    }
                  ]
                },"branches": {
                  Row: {
                    "active": boolean,"address": string | null,"company_id": string,"created_at": string,"id": string,"name": string,"phone": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"address"?: string | null,"company_id": string,"created_at"?: string,"id"?: string,"name": string,"phone"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"address"?: string | null,"company_id"?: string,"created_at"?: string,"id"?: string,"name"?: string,"phone"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "branches_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"companies": {
                  Row: {
                    "created_at": string,"currency": string,"duplicate_window_min": number,"face_match_threshold": number,"face_min_margin": number,"id": string,"logo_path": string | null,"name": string,"pay_frequency": Database["public"]['Enums']["pay_frequency"],"period_anchor_date": string,"punch_lunch": boolean,"require_blink": boolean,"rnc": string | null,"slug": string,"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"currency"?: string,"duplicate_window_min"?: number,"face_match_threshold"?: number,"face_min_margin"?: number,"id"?: string,"logo_path"?: string | null,"name": string,"pay_frequency"?: Database["public"]['Enums']["pay_frequency"],"period_anchor_date"?: string,"punch_lunch"?: boolean,"require_blink"?: boolean,"rnc"?: string | null,"slug": string,"timezone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"currency"?: string,"duplicate_window_min"?: number,"face_match_threshold"?: number,"face_min_margin"?: number,"id"?: string,"logo_path"?: string | null,"name"?: string,"pay_frequency"?: Database["public"]['Enums']["pay_frequency"],"period_anchor_date"?: string,"punch_lunch"?: boolean,"require_blink"?: boolean,"rnc"?: string | null,"slug"?: string,"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"consent_texts": {
                  Row: {
                    "active": boolean,"body": string,"company_id": string | null,"created_at": string,"id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"body": string,"company_id"?: string | null,"created_at"?: string,"id"?: string,"version": number
                  }
                  Update: {
                    "active"?: boolean,"body"?: string,"company_id"?: string | null,"created_at"?: string,"id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "consent_texts_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"departments": {
                  Row: {
                    "active": boolean,"company_id": string,"created_at": string,"id": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"company_id": string,"created_at"?: string,"id"?: string,"name": string
                  }
                  Update: {
                    "active"?: boolean,"company_id"?: string,"created_at"?: string,"id"?: string,"name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "departments_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"devices": {
                  Row: {
                    "active": boolean,"branch_id": string,"clock_offset_ms": number | null,"company_id": string,"created_at": string,"created_by": string | null,"failed_attempts": number,"id": string,"last_seen_at": string | null,"locked_until": string | null,"name": string,"paired_at": string | null,"pairing_code": string,"pin_hash": string,"similarity_threshold": number | null,"token_version": number,"user_agent": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"branch_id": string,"clock_offset_ms"?: number | null,"company_id": string,"created_at"?: string,"created_by"?: string | null,"failed_attempts"?: number,"id"?: string,"last_seen_at"?: string | null,"locked_until"?: string | null,"name": string,"paired_at"?: string | null,"pairing_code": string,"pin_hash": string,"similarity_threshold"?: number | null,"token_version"?: number,"user_agent"?: string | null
                  }
                  Update: {
                    "active"?: boolean,"branch_id"?: string,"clock_offset_ms"?: number | null,"company_id"?: string,"created_at"?: string,"created_by"?: string | null,"failed_attempts"?: number,"id"?: string,"last_seen_at"?: string | null,"locked_until"?: string | null,"name"?: string,"paired_at"?: string | null,"pairing_code"?: string,"pin_hash"?: string,"similarity_threshold"?: number | null,"token_version"?: number,"user_agent"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "devices_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "devices_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"employee_compensation": {
                  Row: {
                    "bank_account_enc": string | null,"bank_account_last4": string | null,"bank_account_type": Database["public"]['Enums']["bank_account_type"] | null,"bank_id": number | null,"bank_key_version": number | null,"company_id": string,"employee_id": string,"hourly_rate": number,"pay_type": Database["public"]['Enums']["pay_type"],"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "bank_account_enc"?: string | null,"bank_account_last4"?: string | null,"bank_account_type"?: Database["public"]['Enums']["bank_account_type"] | null,"bank_id"?: number | null,"bank_key_version"?: number | null,"company_id": string,"employee_id": string,"hourly_rate"?: number,"pay_type"?: Database["public"]['Enums']["pay_type"],"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "bank_account_enc"?: string | null,"bank_account_last4"?: string | null,"bank_account_type"?: Database["public"]['Enums']["bank_account_type"] | null,"bank_id"?: number | null,"bank_key_version"?: number | null,"company_id"?: string,"employee_id"?: string,"hourly_rate"?: number,"pay_type"?: Database["public"]['Enums']["pay_type"],"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "employee_compensation_bank_id_fkey"
      columns: ["bank_id"]
isOneToOne: false
      referencedRelation: "banks"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "employee_compensation_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "employee_compensation_employee_id_fkey"
      columns: ["employee_id"]
isOneToOne: true
      referencedRelation: "employees"
      referencedColumns: ["id"]
    }
                  ]
                },"employee_concepts": {
                  Row: {
                    "amount": number,"company_id": string,"concept_id": string,"created_at": string,"employee_id": string,"id": string,"note": string | null,"valid_from": string,"valid_to": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"company_id": string,"concept_id": string,"created_at"?: string,"employee_id": string,"id"?: string,"note"?: string | null,"valid_from": string,"valid_to"?: string | null
                  }
                  Update: {
                    "amount"?: number,"company_id"?: string,"concept_id"?: string,"created_at"?: string,"employee_id"?: string,"id"?: string,"note"?: string | null,"valid_from"?: string,"valid_to"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "employee_concepts_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "employee_concepts_concept_id_fkey"
      columns: ["concept_id"]
isOneToOne: false
      referencedRelation: "pay_concepts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "employee_concepts_employee_id_fkey"
      columns: ["employee_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id"]
    }
                  ]
                },"employee_credentials": {
                  Row: {
                    "employee_id": string,"failed_attempts": number,"kiosk_pin_hash": string,"locked_until": string | null,"pin_set_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "employee_id": string,"failed_attempts"?: number,"kiosk_pin_hash": string,"locked_until"?: string | null,"pin_set_at"?: string
                  }
                  Update: {
                    "employee_id"?: string,"failed_attempts"?: number,"kiosk_pin_hash"?: string,"locked_until"?: string | null,"pin_set_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "employee_credentials_employee_id_fkey"
      columns: ["employee_id"]
isOneToOne: true
      referencedRelation: "employees"
      referencedColumns: ["id"]
    }
                  ]
                },"employee_shifts": {
                  Row: {
                    "company_id": string,"created_at": string,"created_by": string | null,"employee_id": string,"id": string,"shift_id": string,"valid_from": string,"valid_to": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"created_at"?: string,"created_by"?: string | null,"employee_id": string,"id"?: string,"shift_id": string,"valid_from": string,"valid_to"?: string | null
                  }
                  Update: {
                    "company_id"?: string,"created_at"?: string,"created_by"?: string | null,"employee_id"?: string,"id"?: string,"shift_id"?: string,"valid_from"?: string,"valid_to"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "employee_shifts_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "employee_shifts_employee_id_fkey"
      columns: ["employee_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "employee_shifts_shift_id_fkey"
      columns: ["shift_id"]
isOneToOne: false
      referencedRelation: "shifts"
      referencedColumns: ["id"]
    }
                  ]
                },"employees": {
                  Row: {
                    "branch_id": string,"cedula": string,"code": string,"company_id": string,"created_at": string,"created_by": string | null,"department_id": string | null,"email": string | null,"first_name": string,"hire_date": string,"id": string,"last_name": string,"phone": string | null,"photo_path": string | null,"position_id": string | null,"status": Database["public"]['Enums']["employee_status"],"termination_date": string | null,"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "branch_id": string,"cedula": string,"code": string,"company_id": string,"created_at"?: string,"created_by"?: string | null,"department_id"?: string | null,"email"?: string | null,"first_name": string,"hire_date"?: string,"id"?: string,"last_name": string,"phone"?: string | null,"photo_path"?: string | null,"position_id"?: string | null,"status"?: Database["public"]['Enums']["employee_status"],"termination_date"?: string | null,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "branch_id"?: string,"cedula"?: string,"code"?: string,"company_id"?: string,"created_at"?: string,"created_by"?: string | null,"department_id"?: string | null,"email"?: string | null,"first_name"?: string,"hire_date"?: string,"id"?: string,"last_name"?: string,"phone"?: string | null,"photo_path"?: string | null,"position_id"?: string | null,"status"?: Database["public"]['Enums']["employee_status"],"termination_date"?: string | null,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "employees_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "employees_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "employees_department_id_fkey"
      columns: ["department_id"]
isOneToOne: false
      referencedRelation: "departments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "employees_position_id_fkey"
      columns: ["position_id"]
isOneToOne: false
      referencedRelation: "positions"
      referencedColumns: ["id"]
    }
                  ]
                },"face_embeddings": {
                  Row: {
                    "company_id": string,"created_at": string,"created_by": string | null,"embedding": string,"employee_id": string,"id": string,"model_version": string,"pose": string,"quality_score": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"created_at"?: string,"created_by"?: string | null,"embedding": string,"employee_id": string,"id"?: string,"model_version": string,"pose": string,"quality_score"?: number | null
                  }
                  Update: {
                    "company_id"?: string,"created_at"?: string,"created_by"?: string | null,"embedding"?: string,"employee_id"?: string,"id"?: string,"model_version"?: string,"pose"?: string,"quality_score"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "face_embeddings_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "face_embeddings_employee_id_fkey"
      columns: ["employee_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id"]
    }
                  ]
                },"holidays": {
                  Row: {
                    "company_id": string | null,"created_at": string,"date": string,"id": string,"moved_from": string | null,"name": string,"surcharge_pct": number | null,"verified": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id"?: string | null,"created_at"?: string,"date": string,"id"?: string,"moved_from"?: string | null,"name": string,"surcharge_pct"?: number | null,"verified"?: boolean
                  }
                  Update: {
                    "company_id"?: string | null,"created_at"?: string,"date"?: string,"id"?: string,"moved_from"?: string | null,"name"?: string,"surcharge_pct"?: number | null,"verified"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "holidays_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"labor_rules": {
                  Row: {
                    "company_id": string,"description": string,"id": string,"key": string,"legal_reference": string | null,"updated_at": string,"updated_by": string | null,"value": NonNullable<Json>,"verified": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"description": string,"id"?: string,"key": string,"legal_reference"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"value": NonNullable<Json>,"verified"?: boolean
                  }
                  Update: {
                    "company_id"?: string,"description"?: string,"id"?: string,"key"?: string,"legal_reference"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"value"?: NonNullable<Json>,"verified"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "labor_rules_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"leaves": {
                  Row: {
                    "approved_by": string | null,"company_id": string,"created_at": string,"employee_id": string,"end_date": string,"id": string,"note": string | null,"paid": boolean,"start_date": string,"type": Database["public"]['Enums']["leave_type"]
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_by"?: string | null,"company_id": string,"created_at"?: string,"employee_id": string,"end_date": string,"id"?: string,"note"?: string | null,"paid"?: boolean,"start_date": string,"type": Database["public"]['Enums']["leave_type"]
                  }
                  Update: {
                    "approved_by"?: string | null,"company_id"?: string,"created_at"?: string,"employee_id"?: string,"end_date"?: string,"id"?: string,"note"?: string | null,"paid"?: boolean,"start_date"?: string,"type"?: Database["public"]['Enums']["leave_type"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "leaves_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leaves_employee_id_fkey"
      columns: ["employee_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id"]
    }
                  ]
                },"loan_payments": {
                  Row: {
                    "amount": number,"company_id": string,"created_at": string,"id": string,"loan_id": string,"payroll_item_id": string,"run_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"company_id": string,"created_at"?: string,"id"?: string,"loan_id": string,"payroll_item_id": string,"run_id": string
                  }
                  Update: {
                    "amount"?: number,"company_id"?: string,"created_at"?: string,"id"?: string,"loan_id"?: string,"payroll_item_id"?: string,"run_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "loan_payments_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "loan_payments_loan_id_fkey"
      columns: ["loan_id"]
isOneToOne: false
      referencedRelation: "loans"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "loan_payments_payroll_item_id_fkey"
      columns: ["payroll_item_id"]
isOneToOne: false
      referencedRelation: "payroll_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "loan_payments_run_id_fkey"
      columns: ["run_id"]
isOneToOne: false
      referencedRelation: "payroll_runs"
      referencedColumns: ["id"]
    }
                  ]
                },"loans": {
                  Row: {
                    "balance": number,"company_id": string,"created_at": string,"created_by": string | null,"employee_id": string,"id": string,"installment_amount": number,"installments": number,"kind": Database["public"]['Enums']["loan_kind"],"note": string | null,"principal": number,"start_date": string,"status": Database["public"]['Enums']["loan_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "balance": number,"company_id": string,"created_at"?: string,"created_by"?: string | null,"employee_id": string,"id"?: string,"installment_amount": number,"installments": number,"kind": Database["public"]['Enums']["loan_kind"],"note"?: string | null,"principal": number,"start_date": string,"status"?: Database["public"]['Enums']["loan_status"]
                  }
                  Update: {
                    "balance"?: number,"company_id"?: string,"created_at"?: string,"created_by"?: string | null,"employee_id"?: string,"id"?: string,"installment_amount"?: number,"installments"?: number,"kind"?: Database["public"]['Enums']["loan_kind"],"note"?: string | null,"principal"?: number,"start_date"?: string,"status"?: Database["public"]['Enums']["loan_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "loans_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "loans_employee_id_fkey"
      columns: ["employee_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id"]
    }
                  ]
                },"memberships": {
                  Row: {
                    "active": boolean,"branch_id": string | null,"company_id": string,"created_at": string,"created_by": string | null,"id": string,"role": Database["public"]['Enums']["app_role"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"branch_id"?: string | null,"company_id": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"role": Database["public"]['Enums']["app_role"],"user_id": string
                  }
                  Update: {
                    "active"?: boolean,"branch_id"?: string | null,"company_id"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"role"?: Database["public"]['Enums']["app_role"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "memberships_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "memberships_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"pay_concepts": {
                  Row: {
                    "active": boolean,"affects_isr": boolean,"affects_tss": boolean,"code": string,"company_id": string,"created_at": string,"id": string,"kind": Database["public"]['Enums']["line_kind"],"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"affects_isr"?: boolean,"affects_tss"?: boolean,"code": string,"company_id": string,"created_at"?: string,"id"?: string,"kind": Database["public"]['Enums']["line_kind"],"name": string
                  }
                  Update: {
                    "active"?: boolean,"affects_isr"?: boolean,"affects_tss"?: boolean,"code"?: string,"company_id"?: string,"created_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["line_kind"],"name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pay_concepts_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"payroll_adjustments": {
                  Row: {
                    "affects_isr": boolean,"affects_tss": boolean,"amount": number,"company_id": string,"concept_id": string | null,"created_at": string,"created_by": string | null,"description": string,"employee_id": string,"id": string,"kind": Database["public"]['Enums']["line_kind"],"run_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "affects_isr"?: boolean,"affects_tss"?: boolean,"amount": number,"company_id": string,"concept_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"description": string,"employee_id": string,"id"?: string,"kind": Database["public"]['Enums']["line_kind"],"run_id": string
                  }
                  Update: {
                    "affects_isr"?: boolean,"affects_tss"?: boolean,"amount"?: number,"company_id"?: string,"concept_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string,"employee_id"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["line_kind"],"run_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payroll_adjustments_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payroll_adjustments_concept_id_fkey"
      columns: ["concept_id"]
isOneToOne: false
      referencedRelation: "pay_concepts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payroll_adjustments_employee_id_fkey"
      columns: ["employee_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payroll_adjustments_run_id_fkey"
      columns: ["run_id"]
isOneToOne: false
      referencedRelation: "payroll_runs"
      referencedColumns: ["id"]
    }
                  ]
                },"payroll_item_lines": {
                  Row: {
                    "amount": number,"code": string,"company_id": string,"description": string,"id": string,"item_id": string,"kind": Database["public"]['Enums']["line_kind"],"loan_id": string | null,"quantity": number | null,"rate": number | null,"run_id": string,"sort": number
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"code": string,"company_id": string,"description": string,"id"?: string,"item_id": string,"kind": Database["public"]['Enums']["line_kind"],"loan_id"?: string | null,"quantity"?: number | null,"rate"?: number | null,"run_id": string,"sort"?: number
                  }
                  Update: {
                    "amount"?: number,"code"?: string,"company_id"?: string,"description"?: string,"id"?: string,"item_id"?: string,"kind"?: Database["public"]['Enums']["line_kind"],"loan_id"?: string | null,"quantity"?: number | null,"rate"?: number | null,"run_id"?: string,"sort"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "payroll_item_lines_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payroll_item_lines_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "payroll_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payroll_item_lines_loan_id_fkey"
      columns: ["loan_id"]
isOneToOne: false
      referencedRelation: "loans"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payroll_item_lines_run_id_fkey"
      columns: ["run_id"]
isOneToOne: false
      referencedRelation: "payroll_runs"
      referencedColumns: ["id"]
    }
                  ]
                },"payroll_items": {
                  Row: {
                    "bonus_amount": number,"branch_id": string,"company_id": string,"employee_id": string,"employee_snapshot": NonNullable<Json>,"gross": number,"holiday_min": number,"hourly_rate": number,"id": string,"isr": number,"isr_base": number,"loan_deductions": number,"net": number,"night_min": number,"ot1_min": number,"ot2_min": number,"other_deductions": number,"paid_leave_min": number,"pay_type": Database["public"]['Enums']["pay_type"],"production_amount": number,"regular_min": number,"rest_day_min": number,"run_id": string,"total_deductions": number,"tss_afp": number,"tss_base": number,"tss_sfs": number,"warnings": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "bonus_amount"?: number,"branch_id": string,"company_id": string,"employee_id": string,"employee_snapshot"?: NonNullable<Json>,"gross"?: number,"holiday_min"?: number,"hourly_rate"?: number,"id"?: string,"isr"?: number,"isr_base"?: number,"loan_deductions"?: number,"net"?: number,"night_min"?: number,"ot1_min"?: number,"ot2_min"?: number,"other_deductions"?: number,"paid_leave_min"?: number,"pay_type": Database["public"]['Enums']["pay_type"],"production_amount"?: number,"regular_min"?: number,"rest_day_min"?: number,"run_id": string,"total_deductions"?: number,"tss_afp"?: number,"tss_base"?: number,"tss_sfs"?: number,"warnings"?: (string)[]
                  }
                  Update: {
                    "bonus_amount"?: number,"branch_id"?: string,"company_id"?: string,"employee_id"?: string,"employee_snapshot"?: NonNullable<Json>,"gross"?: number,"holiday_min"?: number,"hourly_rate"?: number,"id"?: string,"isr"?: number,"isr_base"?: number,"loan_deductions"?: number,"net"?: number,"night_min"?: number,"ot1_min"?: number,"ot2_min"?: number,"other_deductions"?: number,"paid_leave_min"?: number,"pay_type"?: Database["public"]['Enums']["pay_type"],"production_amount"?: number,"regular_min"?: number,"rest_day_min"?: number,"run_id"?: string,"total_deductions"?: number,"tss_afp"?: number,"tss_base"?: number,"tss_sfs"?: number,"warnings"?: (string)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "payroll_items_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payroll_items_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payroll_items_employee_id_fkey"
      columns: ["employee_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payroll_items_run_id_fkey"
      columns: ["run_id"]
isOneToOne: false
      referencedRelation: "payroll_runs"
      referencedColumns: ["id"]
    }
                  ]
                },"payroll_payments": {
                  Row: {
                    "amount": number,"company_id": string,"created_at": string,"id": string,"method": Database["public"]['Enums']["payment_method"],"paid_at": string,"payroll_item_id": string | null,"recorded_by": string | null,"reference": string | null,"run_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"company_id": string,"created_at"?: string,"id"?: string,"method": Database["public"]['Enums']["payment_method"],"paid_at": string,"payroll_item_id"?: string | null,"recorded_by"?: string | null,"reference"?: string | null,"run_id": string
                  }
                  Update: {
                    "amount"?: number,"company_id"?: string,"created_at"?: string,"id"?: string,"method"?: Database["public"]['Enums']["payment_method"],"paid_at"?: string,"payroll_item_id"?: string | null,"recorded_by"?: string | null,"reference"?: string | null,"run_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payroll_payments_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payroll_payments_payroll_item_id_fkey"
      columns: ["payroll_item_id"]
isOneToOne: false
      referencedRelation: "payroll_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payroll_payments_run_id_fkey"
      columns: ["run_id"]
isOneToOne: false
      referencedRelation: "payroll_runs"
      referencedColumns: ["id"]
    }
                  ]
                },"payroll_runs": {
                  Row: {
                    "approved_at": string | null,"approved_by": string | null,"branch_id": string | null,"company_id": string,"created_at": string,"created_by": string | null,"frequency": Database["public"]['Enums']["pay_frequency"],"generated_at": string | null,"id": string,"note": string | null,"paid_at": string | null,"pay_date": string | null,"period_end": string,"period_start": string,"replaces_run_id": string | null,"reviewed_at": string | null,"reviewed_by": string | null,"rules_snapshot": Json | null,"status": Database["public"]['Enums']["payroll_status"],"totals": NonNullable<Json>,"voided_at": string | null,"voided_by": string | null,"voided_reason": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"branch_id"?: string | null,"company_id": string,"created_at"?: string,"created_by"?: string | null,"frequency": Database["public"]['Enums']["pay_frequency"],"generated_at"?: string | null,"id"?: string,"note"?: string | null,"paid_at"?: string | null,"pay_date"?: string | null,"period_end": string,"period_start": string,"replaces_run_id"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"rules_snapshot"?: Json | null,"status"?: Database["public"]['Enums']["payroll_status"],"totals"?: NonNullable<Json>,"voided_at"?: string | null,"voided_by"?: string | null,"voided_reason"?: string | null
                  }
                  Update: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"branch_id"?: string | null,"company_id"?: string,"created_at"?: string,"created_by"?: string | null,"frequency"?: Database["public"]['Enums']["pay_frequency"],"generated_at"?: string | null,"id"?: string,"note"?: string | null,"paid_at"?: string | null,"pay_date"?: string | null,"period_end"?: string,"period_start"?: string,"replaces_run_id"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"rules_snapshot"?: Json | null,"status"?: Database["public"]['Enums']["payroll_status"],"totals"?: NonNullable<Json>,"voided_at"?: string | null,"voided_by"?: string | null,"voided_reason"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "payroll_runs_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payroll_runs_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payroll_runs_replaces_run_id_fkey"
      columns: ["replaces_run_id"]
isOneToOne: false
      referencedRelation: "payroll_runs"
      referencedColumns: ["id"]
    }
                  ]
                },"positions": {
                  Row: {
                    "active": boolean,"company_id": string,"created_at": string,"id": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"company_id": string,"created_at"?: string,"id"?: string,"name": string
                  }
                  Update: {
                    "active"?: boolean,"company_id"?: string,"created_at"?: string,"id"?: string,"name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "positions_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"production_entries": {
                  Row: {
                    "amount": number | null,"branch_id": string,"company_id": string,"created_at": string,"created_by": string | null,"employee_id": string,"id": string,"import_id": string | null,"item_id": string,"locked": boolean,"note": string | null,"payroll_run_id": string | null,"quantity": number,"rate_snapshot": number,"source": string,"work_date": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount"?: never,"branch_id": string,"company_id": string,"created_at"?: string,"created_by"?: string | null,"employee_id": string,"id"?: string,"import_id"?: string | null,"item_id": string,"locked"?: boolean,"note"?: string | null,"payroll_run_id"?: string | null,"quantity": number,"rate_snapshot": number,"source"?: string,"work_date": string
                  }
                  Update: {
                    "amount"?: never,"branch_id"?: string,"company_id"?: string,"created_at"?: string,"created_by"?: string | null,"employee_id"?: string,"id"?: string,"import_id"?: string | null,"item_id"?: string,"locked"?: boolean,"note"?: string | null,"payroll_run_id"?: string | null,"quantity"?: number,"rate_snapshot"?: number,"source"?: string,"work_date"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "production_entries_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "production_entries_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "production_entries_employee_id_fkey"
      columns: ["employee_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "production_entries_import_id_fkey"
      columns: ["import_id"]
isOneToOne: false
      referencedRelation: "production_imports"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "production_entries_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "production_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "production_entries_payroll_run_id_fkey"
      columns: ["payroll_run_id"]
isOneToOne: false
      referencedRelation: "payroll_runs"
      referencedColumns: ["id"]
    }
                  ]
                },"production_goals": {
                  Row: {
                    "active": boolean,"bonus_type": Database["public"]['Enums']["bonus_type"],"bonus_value": number,"company_id": string,"created_at": string,"daily_target_qty": number,"department_id": string | null,"employee_id": string | null,"id": string,"item_id": string,"valid_from": string,"valid_to": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"bonus_type"?: Database["public"]['Enums']["bonus_type"],"bonus_value"?: number,"company_id": string,"created_at"?: string,"daily_target_qty": number,"department_id"?: string | null,"employee_id"?: string | null,"id"?: string,"item_id": string,"valid_from": string,"valid_to"?: string | null
                  }
                  Update: {
                    "active"?: boolean,"bonus_type"?: Database["public"]['Enums']["bonus_type"],"bonus_value"?: number,"company_id"?: string,"created_at"?: string,"daily_target_qty"?: number,"department_id"?: string | null,"employee_id"?: string | null,"id"?: string,"item_id"?: string,"valid_from"?: string,"valid_to"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "production_goals_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "production_goals_department_id_fkey"
      columns: ["department_id"]
isOneToOne: false
      referencedRelation: "departments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "production_goals_employee_id_fkey"
      columns: ["employee_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "production_goals_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "production_items"
      referencedColumns: ["id"]
    }
                  ]
                },"production_imports": {
                  Row: {
                    "company_id": string,"created_at": string,"created_by": string,"error_rows": number,"errors": NonNullable<Json>,"file_name": string,"id": string,"ok_rows": number,"total_rows": number
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"created_at"?: string,"created_by": string,"error_rows": number,"errors"?: NonNullable<Json>,"file_name": string,"id"?: string,"ok_rows": number,"total_rows": number
                  }
                  Update: {
                    "company_id"?: string,"created_at"?: string,"created_by"?: string,"error_rows"?: number,"errors"?: NonNullable<Json>,"file_name"?: string,"id"?: string,"ok_rows"?: number,"total_rows"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "production_imports_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"production_items": {
                  Row: {
                    "active": boolean,"code": string,"company_id": string,"created_at": string,"id": string,"name": string,"rate_per_unit": number,"unit": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"code": string,"company_id": string,"created_at"?: string,"id"?: string,"name": string,"rate_per_unit": number,"unit"?: string
                  }
                  Update: {
                    "active"?: boolean,"code"?: string,"company_id"?: string,"created_at"?: string,"id"?: string,"name"?: string,"rate_per_unit"?: number,"unit"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "production_items_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "avatar_path": string | null,"created_at": string,"email": string | null,"full_name": string,"id": string,"phone": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_path"?: string | null,"created_at"?: string,"email"?: string | null,"full_name"?: string,"id": string,"phone"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "avatar_path"?: string | null,"created_at"?: string,"email"?: string | null,"full_name"?: string,"id"?: string,"phone"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"punches": {
                  Row: {
                    "branch_id": string,"client_captured_at": string | null,"client_uuid": string | null,"company_id": string,"created_at": string,"device_id": string | null,"employee_id": string,"evidence_path": string | null,"id": string,"liveness_method": string | null,"liveness_score": number | null,"needs_review": boolean,"punched_at": string,"review_note": string | null,"reviewed_at": string | null,"reviewed_by": string | null,"similarity": number | null,"source": Database["public"]['Enums']["punch_source"],"type": Database["public"]['Enums']["punch_type"],"void_reason": string | null,"voided": boolean,"voided_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "branch_id": string,"client_captured_at"?: string | null,"client_uuid"?: string | null,"company_id": string,"created_at"?: string,"device_id"?: string | null,"employee_id": string,"evidence_path"?: string | null,"id"?: string,"liveness_method"?: string | null,"liveness_score"?: number | null,"needs_review"?: boolean,"punched_at"?: string,"review_note"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"similarity"?: number | null,"source": Database["public"]['Enums']["punch_source"],"type": Database["public"]['Enums']["punch_type"],"void_reason"?: string | null,"voided"?: boolean,"voided_by"?: string | null
                  }
                  Update: {
                    "branch_id"?: string,"client_captured_at"?: string | null,"client_uuid"?: string | null,"company_id"?: string,"created_at"?: string,"device_id"?: string | null,"employee_id"?: string,"evidence_path"?: string | null,"id"?: string,"liveness_method"?: string | null,"liveness_score"?: number | null,"needs_review"?: boolean,"punched_at"?: string,"review_note"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"similarity"?: number | null,"source"?: Database["public"]['Enums']["punch_source"],"type"?: Database["public"]['Enums']["punch_type"],"void_reason"?: string | null,"voided"?: boolean,"voided_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "punches_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "punches_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "punches_device_id_fkey"
      columns: ["device_id"]
isOneToOne: false
      referencedRelation: "devices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "punches_employee_id_fkey"
      columns: ["employee_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id"]
    }
                  ]
                },"shifts": {
                  Row: {
                    "active": boolean,"color": string,"company_id": string,"created_at": string,"days_of_week": (number)[],"early_leave_tolerance_min": number,"end_time": string,"id": string,"late_tolerance_min": number,"lunch_minutes": number,"lunch_paid": boolean,"name": string,"start_time": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"color"?: string,"company_id": string,"created_at"?: string,"days_of_week"?: (number)[],"early_leave_tolerance_min"?: number,"end_time": string,"id"?: string,"late_tolerance_min"?: number,"lunch_minutes"?: number,"lunch_paid"?: boolean,"name": string,"start_time": string
                  }
                  Update: {
                    "active"?: boolean,"color"?: string,"company_id"?: string,"created_at"?: string,"days_of_week"?: (number)[],"early_leave_tolerance_min"?: number,"end_time"?: string,"id"?: string,"late_tolerance_min"?: number,"lunch_minutes"?: number,"lunch_paid"?: boolean,"name"?: string,"start_time"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shifts_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "add_staff_punch":
{ Args: { "p_at": string,"p_employee_id": string,"p_reason": string,"p_type": Database["public"]['Enums']["punch_type"] }; Returns: string
                           },
"assign_shift":
{ Args: { "p_employee_ids": (string)[],"p_from": string,"p_shift_id": string }; Returns: number
                           },
"can_access_branch":
{ Args: { "p_branch": string,"p_company": string }; Returns: boolean
                           },
"can_access_employee":
{ Args: { "p_employee": string }; Returns: boolean
                           },
"can_manage_employee":
{ Args: { "p_employee": string }; Returns: boolean
                           },
"correct_punch":
{ Args: { "p_new_time": string,"p_new_type": Database["public"]['Enums']["punch_type"],"p_punch_id": string,"p_reason": string }; Returns: undefined
                           },
"create_company":
{ Args: { "p_branch_name"?: string,"p_name": string,"p_rnc"?: string }; Returns: string
                           },
"create_device":
{ Args: { "p_branch_id": string,"p_name": string,"p_pin": string }; Returns: Json
                           },
"delete_biometrics":
{ Args: { "p_employee_id": string,"p_reason": string }; Returns: undefined
                           },
"employee_biometric_status":
{ Args: { "p_employee_ids": (string)[] }; Returns: {
              "employee_id": string,"enrolled_at": string,"has_consent": boolean,"has_pin": boolean,"samples": number
            }[]
                           },
"enroll_face":
{ Args: { "p_employee_id": string,"p_model_version": string,"p_samples": Json }; Returns: Json
                           },
"face_similarity":
{ Args: { "p_l2_distance": number }; Returns: number
                           },
"gen_pairing_code":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"import_production":
{ Args: { "p_company_id": string,"p_errors": Json,"p_file_name": string,"p_rows": Json,"p_total": number }; Returns: Json
                           },
"is_admin":
{ Args: { "p_company": string }; Returns: boolean
                           },
"is_member":
{ Args: { "p_company": string }; Returns: boolean
                           },
"is_staff":
{ Args: { "p_company": string }; Returns: boolean
                           },
"kiosk_change_punch_type":
{ Args: { "p_device_id": string,"p_punch_id": string,"p_type": Database["public"]['Enums']["punch_type"] }; Returns: Json
                           },
"kiosk_check_pin":
{ Args: { "p_device_id": string,"p_pin": string }; Returns: boolean
                           },
"kiosk_device":
{ Args: { "p_device_id": string }; Returns: Json
                           },
"kiosk_heartbeat":
{ Args: { "p_clock_offset_ms": number,"p_device_id": string }; Returns: undefined
                           },
"kiosk_identify":
{ Args: { "p_company_id": string,"p_embedding": string }; Returns: {
              "employee_id": string,"second_similarity": number,"similarity": number
            }[]
                           },
"kiosk_pair":
{ Args: { "p_code": string,"p_pin": string,"p_user_agent"?: string }; Returns: Json
                           },
"kiosk_set_evidence":
{ Args: { "p_device_id": string,"p_path": string,"p_punch_id": string }; Returns: undefined
                           },
"kiosk_unpair":
{ Args: { "p_device_id": string }; Returns: undefined
                           },
"kiosk_verify_employee_pin":
{ Args: { "p_cedula": string,"p_company_id": string,"p_pin": string }; Returns: Json
                           },
"my_employee_ids":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           },
"my_payroll_run_ids":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           },
"next_employee_code":
{ Args: { "p_company": string }; Returns: string
                           },
"punch_type_valid":
{ Args: { "p_at": string,"p_employee_id": string,"p_type": Database["public"]['Enums']["punch_type"] }; Returns: boolean
                           },
"record_payroll_payment":
{ Args: { "p_item_id": string,"p_method": Database["public"]['Enums']["payment_method"],"p_paid_at": string,"p_reference": string,"p_run_id": string }; Returns: Database["public"]['Enums']["payroll_status"]
                           },
"register_punch":
{ Args: { "p_captured_at"?: string,"p_client_uuid"?: string,"p_device_id": string,"p_employee_id": string,"p_liveness_method"?: string,"p_liveness_score"?: number,"p_needs_review"?: boolean,"p_review_note"?: string,"p_similarity"?: number,"p_source": Database["public"]['Enums']["punch_source"],"p_type"?: Database["public"]['Enums']["punch_type"] }; Returns: Json
                           },
"reset_device":
{ Args: { "p_device_id": string,"p_new_pin"?: string }; Returns: Json
                           },
"review_punch":
{ Args: { "p_note"?: string,"p_punch_id": string }; Returns: undefined
                           },
"seed_labor_rules":
{ Args: { "p_company": string }; Returns: undefined
                           },
"set_employee_pin":
{ Args: { "p_employee_id": string,"p_pin": string }; Returns: undefined
                           },
"shares_company_with":
{ Args: { "p_user": string }; Returns: boolean
                           },
"storage_employee_id":
{ Args: { "p_name": string }; Returns: string
                           },
"storage_uuid_at":
{ Args: { "p_index": number,"p_name": string }; Returns: string
                           },
"suggest_punch_type":
{ Args: { "p_at": string,"p_employee_id": string,"p_tz": string }; Returns: Database["public"]['Enums']["punch_type"]
                           },
"transition_payroll":
{ Args: { "p_reason"?: string,"p_run_id": string,"p_to": Database["public"]['Enums']["payroll_status"] }; Returns: Database["public"]['Enums']["payroll_status"]
                           },
"unaccent_safe":
{ Args: { "p": string }; Returns: string
                           },
"user_id_by_email":
{ Args: { "p_email": string }; Returns: string
                           },
"void_punch":
{ Args: { "p_punch_id": string,"p_reason": string }; Returns: undefined
                           }
          }
          Enums: {
            "app_role": "admin"|"supervisor"|"employee","bank_account_type": "savings"|"checking","bonus_type": "fixed"|"percent","day_status": "present"|"late"|"absent"|"excused"|"holiday"|"rest"|"incomplete","employee_status": "active"|"inactive","leave_type": "vacation"|"medical"|"permission"|"maternity"|"other","line_kind": "income"|"deduction","loan_kind": "loan"|"advance","loan_status": "active"|"paid"|"cancelled","pay_frequency": "weekly"|"biweekly"|"monthly","pay_type": "hourly"|"piece"|"mixed","payment_method": "transfer"|"cash"|"check","payroll_status": "draft"|"review"|"approved"|"paid"|"voided","punch_source": "face"|"manual_pin"|"supervisor"|"offline_sync","punch_type": "in"|"lunch_out"|"lunch_in"|"out"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "app_role": ["admin", "supervisor", "employee"],"bank_account_type": ["savings", "checking"],"bonus_type": ["fixed", "percent"],"day_status": ["present", "late", "absent", "excused", "holiday", "rest", "incomplete"],"employee_status": ["active", "inactive"],"leave_type": ["vacation", "medical", "permission", "maternity", "other"],"line_kind": ["income", "deduction"],"loan_kind": ["loan", "advance"],"loan_status": ["active", "paid", "cancelled"],"pay_frequency": ["weekly", "biweekly", "monthly"],"pay_type": ["hourly", "piece", "mixed"],"payment_method": ["transfer", "cash", "check"],"payroll_status": ["draft", "review", "approved", "paid", "voided"],"punch_source": ["face", "manual_pin", "supervisor", "offline_sync"],"punch_type": ["in", "lunch_out", "lunch_in", "out"]
          }
        }
} as const
