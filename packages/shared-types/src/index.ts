import { z } from 'zod';

// ==========================================
// 1. Core Clinical & Operational Enums
// ==========================================

export const RoleCodeEnum = z.enum([
  'SUPER_ADMIN',
  'LAB_OWNER',
  'MEDICAL_DIRECTOR',
  'CHEMIST',
  'PHLEBOTOMIST',
  'RECEPTIONIST',
  'ACCOUNTANT',
]);
export type RoleCode = z.infer<typeof RoleCodeEnum>;

export const TestTypeEnum = z.enum([
  'NUMERIC',
  'PANEL',
  'CALCULATED',
  'QUALITATIVE',
  'SEMI_QUANT',
  'CULTURE',
  'TEXT_RICH',
]);
export type TestType = z.infer<typeof TestTypeEnum>;

export const ParameterInputTypeEnum = z.enum([
  'NUMERIC',
  'SELECT',
  'FORMULA',
  'TEXT',
  'TITER',
]);
export type ParameterInputType = z.infer<typeof ParameterInputTypeEnum>;

export const GenderEnum = z.enum(['MALE', 'FEMALE', 'ANY']);
export type Gender = z.infer<typeof GenderEnum>;

export const PhysiologicalStateEnum = z.enum([
  'NORMAL',
  'PREGNANT_T1',
  'PREGNANT_T2',
  'PREGNANT_T3',
  'FOLLICULAR',
  'OVULATORY',
  'LUTEAL',
  'POSTMENOPAUSAL',
  'FASTING',
  'POSTPRANDIAL',
]);
export type PhysiologicalState = z.infer<typeof PhysiologicalStateEnum>;

export const ResultFlagEnum = z.enum([
  'NORMAL',
  'LOW',
  'HIGH',
  'CRITICAL_LOW',
  'CRITICAL_HIGH',
  'ABNORMAL',
]);
export type ResultFlag = z.infer<typeof ResultFlagEnum>;

export const SampleStatusEnum = z.enum([
  'PENDING_COLLECTION',
  'COLLECTED',
  'IN_TRANSIT',
  'RECEIVED',
  'IN_PROCESS',
  'COMPLETED',
  'REJECTED',
]);
export type SampleStatus = z.infer<typeof SampleStatusEnum>;

export const SampleRejectionReasonEnum = z.enum([
  'HEMOLYZED',
  'LIPEMIC',
  'CLOTTED',
  'QNS',
  'WRONG_TUBE',
  'MISLABELED',
  'DELAYED_TRANSPORT',
]);
export type SampleRejectionReason = z.infer<typeof SampleRejectionReasonEnum>;

export const OrderWorkflowStatusEnum = z.enum([
  'PENDING',
  'IN_PROGRESS',
  'DRAFT',
  'TECH_VERIFIED',
  'MEDICALLY_APPROVED',
  'AMENDED',
  'CANCELLED',
]);
export type OrderWorkflowStatus = z.infer<typeof OrderWorkflowStatusEnum>;

export const PaymentMethodEnum = z.enum([
  'CASH',
  'CARD',
  'INSTAPAY',
  'EWALLET',
  'BANK_TRANSFER',
]);
export type PaymentMethod = z.infer<typeof PaymentMethodEnum>;

export const AliasTypeEnum = z.enum([
  'EN_ABBR',
  'EN_SYNONYM',
  'AR_OFFICIAL',
  'AR_COLLOQUIAL',
  'AR_PHONETIC',
  'LOINC',
  'LEGACY_CODE',
]);
export type AliasType = z.infer<typeof AliasTypeEnum>;

// ==========================================
// 2. ISO 9241 / ISO 15189 Eye-Comfort Design Tokens
// ==========================================

export const ISO_DESIGN_TOKENS = {
  light: {
    canvas: '#F4F7FA',
    surface: '#FFFFFF',
    surfaceElevated: '#F8FAFC',
    border: '#E2E8F0',
    textPrimary: '#0F172A',
    textSecondary: '#475569',
    textMuted: '#64748B',
    primary: '#0F766E',
    primaryHover: '#0D9488',
    primarySoft: '#CCFBF1',
    accent: '#0369A1',
    accentSoft: '#E0F2FE',
  },
  dark: {
    canvas: '#0B1220',
    surface: '#131E32',
    surfaceElevated: '#1B2A44',
    border: '#23324D',
    textPrimary: '#E8EEF6',
    textSecondary: '#94A3B8',
    textMuted: '#64748B',
    primary: '#14B8A6',
    primaryHover: '#2DD4BF',
    primarySoft: '#134E4A',
    accent: '#38BDF8',
    accentSoft: '#0C4A6E',
  },
  semantic: {
    normal: { fg: '#059669', bg: '#ECFDF5', darkBg: '#064E3B', labelAr: 'طبيعي', labelEn: 'Normal' },
    pending: { fg: '#D97706', bg: '#FFFBEB', darkBg: '#78350F', labelAr: 'قيد الانتظار', labelEn: 'Pending' },
    abnormal: { fg: '#EA580C', bg: '#FFF7ED', darkBg: '#7C2D12', labelAr: 'غير طبيعي', labelEn: 'Abnormal' },
    critical: { fg: '#DC2626', bg: '#FEF2F2', darkBg: '#7F1D1D', labelAr: 'قيمة حرجة', labelEn: 'Critical' },
    info: { fg: '#0284C7', bg: '#F0F9FF', darkBg: '#0C4A6E', labelAr: 'معلومة', labelEn: 'Info' },
  },
  tubes: {
    LAVENDER_EDTA: { color: '#7C3AED', labelAr: 'أنبوبة EDTA (موف)', labelEn: 'EDTA (Lavender)' },
    YELLOW_SERUM_GEL: { color: '#EAB308', labelAr: 'أنبوبة سيرم جل (أصفر)', labelEn: 'Serum Gel (Yellow)' },
    LIGHT_BLUE_CITRATE: { color: '#38BDF8', labelAr: 'أنبوبة سيترات (أزرق فاتح)', labelEn: 'Citrate 3.2% (Light Blue)' },
    GREY_FLUORIDE: { color: '#64748B', labelAr: 'أنبوبة فلورايد (رمادي)', labelEn: 'Fluoride (Grey)' },
    GREEN_HEPARIN: { color: '#16A34A', labelAr: 'أنبوبة هيبارين (أخضر)', labelEn: 'Heparin (Green)' },
    STERILE_CUP: { color: '#F97316', labelAr: 'عبوة معقمة', labelEn: 'Sterile Cup' },
    CLEAN_CONTAINER: { color: '#94A3B8', labelAr: 'عبوة نظيفة', labelEn: 'Clean Container' },
    SWAB_TRANSPORT: { color: '#EC4899', labelAr: 'مسحة بوسط ناقل', labelEn: 'Transport Swab' },
    BLOOD_CULTURE_BOTTLE: { color: '#B91C1C', labelAr: 'زجاجة مزرعة دم', labelEn: 'Blood Culture Bottle' },
    FORMALIN_JAR: { color: '#0284C7', labelAr: 'عبوة فورمالين 10%', labelEn: 'Formalin 10% Jar' },
  },
} as const;

// ==========================================
// 3. Shared Validation Schemas (API + Web + Mobile)
// ==========================================

export const BulkRepricingRequestSchema = z.object({
  scope: z.enum(['ALL', 'DEPARTMENT', 'SELECTED']),
  departmentId: z.string().optional(),
  testIds: z.array(z.string()).optional(),
  mode: z.enum(['PERCENTAGE', 'FIXED_AMOUNT']),
  value: z.number().min(-90).max(500),
  roundingStep: z.union([z.literal(1), z.literal(5), z.literal(10)]).default(5),
  reason: z.string().min(2).max(200),
  dryRun: z.boolean().default(true),
  channel: z.enum(['WEB_CONTROL_PANEL', 'MOBILE_ADMIN_APP']).default('WEB_CONTROL_PANEL'),
});
export type BulkRepricingRequest = z.infer<typeof BulkRepricingRequestSchema>;

export const SingleRepriceSchema = z.object({
  newPrice: z.number().min(0).max(1000000),
  reason: z.string().min(2).max(200).optional(),
  channel: z.enum(['WEB_CONTROL_PANEL', 'MOBILE_ADMIN_APP']).default('WEB_CONTROL_PANEL'),
});
export type SingleRepriceInput = z.infer<typeof SingleRepriceSchema>;

export const CreatePatientSchema = z.object({
  fullNameAr: z.string().min(2).max(160),
  fullNameEn: z.string().max(160).optional(),
  nationalId: z.string().max(32).optional(),
  phone: z.string().min(6).max(32),
  whatsappPhone: z.string().max(32).optional(),
  gender: z.enum(['MALE', 'FEMALE']),
  dateOfBirth: z.string(), // ISO date YYYY-MM-DD
  medicalNotes: z.record(z.any()).optional(),
});
export type CreatePatientInput = z.infer<typeof CreatePatientSchema>;

export const CreateVisitSchema = z.object({
  patientId: z.string(),
  branchId: z.string().optional(),
  contractId: z.string().optional(),
  referringDoctorId: z.string().optional(),
  physiologicalState: PhysiologicalStateEnum.default('NORMAL'),
  priority: z.enum(['ROUTINE', 'STAT']).default('ROUTINE'),
  testIds: z.array(z.string()).default([]),
  packageIds: z.array(z.string()).default([]),
  discountAmount: z.number().min(0).default(0),
  discountReason: z.string().max(200).optional(),
  paidAmount: z.number().min(0).default(0),
  paymentMethod: PaymentMethodEnum.default('CASH'),
  referringDoctorName: z.string().max(120).optional(),
});
export type CreateVisitInput = z.infer<typeof CreateVisitSchema>;

export const ArchiveSearchQuerySchema = z.object({
  q: z.string().optional(),
  patientName: z.string().optional(),
  phone: z.string().optional(),
  visitNumber: z.string().optional(),
  testQuery: z.string().optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  onlyAbnormal: z.boolean().optional(),
  status: z.string().optional(),
  limit: z.number().int().min(1).max(100).default(30),
});
export type ArchiveSearchQuery = z.infer<typeof ArchiveSearchQuerySchema>;

export const ResultEntryItemSchema = z.object({
  parameterId: z.string(),
  rawValue: z.string(),
  comment: z.string().optional(),
});

export const SaveOrderResultsSchema = z.object({
  values: z.array(ResultEntryItemSchema).optional(),
  cultureResult: z
    .object({
      growthStatus: z.enum(['NO_GROWTH', 'GROWTH']),
      organism: z.string().optional(),
      colonyCount: z.string().optional(),
      gramStain: z.string().optional(),
      antibiotics: z
        .array(
          z.object({
            name: z.string(),
            interpretation: z.enum(['S', 'I', 'R']),
            mic: z.string().optional(),
          }),
        )
        .default([]),
      notes: z.string().optional(),
    })
    .optional(),
  richTextReport: z.string().optional(),
});
export type SaveOrderResultsInput = z.infer<typeof SaveOrderResultsSchema>;

export const LicensePayloadSchema = z.object({
  tenantId: z.string(),
  tenantSlug: z.string(),
  planCode: z.enum(['STARTER', 'PRO', 'ENTERPRISE']),
  maxBranches: z.number().int().min(1),
  maxUsers: z.number().int().min(1),
  features: z.array(z.string()),
  issuedAt: z.string(),
  expiresAt: z.string(),
  offlineGraceDays: z.number().int().min(1).max(30).default(14),
});
export type LicensePayload = z.infer<typeof LicensePayloadSchema>;
