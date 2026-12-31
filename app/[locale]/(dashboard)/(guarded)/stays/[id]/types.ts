import type { FormField, FormValues } from "@/lib/records/specialty-forms";
import type { ResultParameter } from "@/lib/laboratory/results";
import type { RadiologyReportData } from "@/lib/radiology/report";
import type { RecordedDiagnosis } from "@/components/shared/diagnosis-list";

export type StayPrescriptionItem = {
  drug: string;
  dosage: string;
  frequency: string;
  duration: string;
};

export type StayPrescription = {
  id: string;
  prescribedAt: string;
  prescriberId: string;
  status: string;
  items?: StayPrescriptionItem[];
};

// One dose given, refused or not given for a prescribed line (docs/adr/0010).
export type StayAdministration = {
  id: string;
  prescriptionId: string;
  lineIndex: number;
  drugName: string;
  prescribedDosage: string | null;
  status: "given" | "refused" | "not_given";
  dose: string | null;
  reason: string | null;
  notes: string | null;
  administeredAt: string;
  recordedById: string;
  voidedAt: string | null;
  voidedById: string | null;
  voidReason: string | null;
};

// A specialty form filled on the stay (docs/adr/0012); voided ones are not sent here.
export type StaySpecialtyForm = {
  id: string;
  templateName: string;
  fields: FormField[];
  values: FormValues;
  authorId: string;
  createdAt: string;
};

export type StayExamRequest = {
  id: string;
  requestedAt: string;
  type: string;
  examLabel: string;
  examCode: string;
  urgency: string;
  status: string;
  prescriberId: string;
  completedAt: string | null;
  // Latest result: lab parameters, or a radiology report (which may also carry parameters).
  results?: {
    id: string;
    performerId: string;
    validatedAt: string | null;
    validatedBy: string | null;
    isCritical: boolean;
    reportUrl: string | null;
    resultData: { parameters?: ResultParameter[] } & Partial<RadiologyReportData>;
  }[];
};

export type StayMedicalRecord = {
  id: string;
  type: string;
  title: string | null;
  content: string;
  createdAt: string;
  authorId: string;
  isSigned: boolean;
  isConfidential?: boolean;
  // True when the server removed the text: the reader may not read this confidential note.
  contentHidden?: boolean;
};

export type StayVitals = {
  id: string;
  recordedAt: string;
  bloodPressureSystolic: number | null;
  bloodPressureDiastolic: number | null;
  pulse: number | null;
  temperature: string | null;
  weight: string | null;
  height: string | null;
  spo2: number | null;
};

// A referral from (incoming) or to (outgoing) another facility (docs/adr/0013).
export type StayReferral = {
  id: string;
  direction: "incoming" | "outgoing";
  facilityName: string;
  reason: string;
  transportMode: "facility_ambulance" | "other_ambulance" | "own_means" | null;
  patientCondition: string | null;
  referredAt: string;
  recordedById: string;
  feedbackAt: string | null;
  feedbackSummary: string | null;
  feedbackById: string | null;
  // Ambulance trips made for this referral (cancelled ones left out).
  trips: { id: string; departedAt: string; returnedAt: string | null; ambulance: { plate: string; label: string } }[];
};

export type StayDetail = {
  id: string;
  patientId: string;
  stayNumber: string;
  type: string;
  status: string;
  admissionDate: string;
  dischargeDate: string | null;
  admissionReason: string | null;
  dischargeSummary: string | null;
  departmentId: string | null;
  bedId: string | null;
  attendingDoctorId: string | null;
  triageAcuity: "resuscitation" | "emergent" | "urgent" | "less_urgent" | "non_urgent" | null;
  pmsiCode: string | null;
  pmsiValidated: boolean;
  consultationStatus: "awaiting_payment" | "waiting" | "claimed" | "completed";
  medicalAct: { code: string; label: string; price: number } | null;
  hospitalization: {
    status: "awaiting_payment" | "admitted";
    actLabel: string | null;
    bedLabel: string | null;
    departmentName: string | null;
    requestedAt: string | null;
    hospitalizedAt: string | null;
  } | null;
  userNames: Record<string, string>;
  vitalSigns: StayVitals[];
  patient: {
    id: string;
    firstName: string;
    lastName: string;
    ipp: string;
    birthDate: string;
    gender: string;
    bloodGroup: string | null;
    allergies: unknown;
    chronicConditions: unknown;
  };
  medicalRecords: StayMedicalRecord[];
  diagnoses: RecordedDiagnosis[];
  prescriptions: StayPrescription[];
  // Latest first, voided entries included.
  medicationAdministrations: StayAdministration[];
  specialtyForms: StaySpecialtyForm[];
  referrals: StayReferral[];
  examRequests: StayExamRequest[];
};

export type Doctor = {
  id: string;
  fullName: string;
  specialty: string | null;
};

export type Department = {
  id: string;
  name: string;
  code: string;
};

export type Bed = {
  id: string;
  code: string;
  label: string;
  departmentId: string;
  roomTypeId?: string | null;
  status: "available" | "occupied" | "maintenance" | "reserved" | "cleaning";
};

export type OrderSource = "laboratory" | "radiology" | "medical_act";

export type CatalogOption = {
  code: string;
  label: string;
  price: number | null;
};

export type MedicalActOption = CatalogOption & {
  categoryId: string;
  categoryName: string;
};

export type OrderItem = {
  source: OrderSource;
  code: string;
  urgency: "routine" | "urgent" | "stat";
};
