import {
  Firestore,
  doc,
  getDoc,
  writeBatch,
} from 'firebase/firestore';

export const SCHOOL_MODULE_KEYS = [
  'core',
  'classes',
  'staff',
  'users',
  'organization',
  'plans',
  'attendance',
  'academic',
  'conduct',
  'activities',
  'reports',
  'audit',
] as const;

export type SchoolModuleKey = (typeof SCHOOL_MODULE_KEYS)[number];
export type TrackedSectionKey = SchoolModuleKey | 'students';

export const STUDENT_CHUNK_SIZE = 150;
export const MAX_AUDIT_LOGS = 500;
export const SCHEMA_VERSION = 2;

export interface SchoolDatabaseMeta {
  schemaVersion: number;
  version: number;
  updatedAt: string;
  updatedBy: string;
  studentChunkCount: number;
  totalStudents: number;
  totalClasses: number;
  moduleVersions: Record<TrackedSectionKey, number>;
}

export interface SchoolDatabasePayload {
  school?: any;
  schoolYears?: any[];
  classes?: any[];
  students?: any[];
  subjectTeachers?: any[];
  teachers?: any[];
  departments?: any[];
  users?: any[];
  seats?: any[];
  classroomConfig?: any;
  classOfficers?: any[];
  parentRepresentatives?: any[];
  yearlyPlan?: any;
  monthlyPlans?: any[];
  scheduleWorkItems?: any[];
  attendanceRecords?: any[];
  academicScores?: any[];
  subjectTrackings?: any[];
  conductRecords?: any[];
  violationRecords?: any[];
  weeklyConductLogs?: any[];
  studentProgressEntries?: any[];
  studentSupportTags?: any[];
  classActivities?: any[];
  competitionClassConfig?: any;
  groupCompetitionRecords?: any[];
  awardRecords?: any[];
  talentProfiles?: any[];
  termLocks?: any[];
  semesterSummaryReports?: any[];
  yearEndSummaryReport?: any;
  studentSemesterComments?: any[];
  classBookApprovals?: any[];
  auditLogs?: any[];
  settings?: any;
}

export interface LoadedFirestoreDatabase {
  version: number;
  updatedAt: string;
  data: SchoolDatabasePayload;
  meta: SchoolDatabaseMeta;
  moduleHashes: Record<TrackedSectionKey, string>;
  source: 'modular_v2' | 'migrated_from_v1';
}

export interface SaveFirestoreResult {
  version: number;
  updatedAt: string;
  writtenSections: TrackedSectionKey[];
  studentChunkCount: number;
  meta: SchoolDatabaseMeta;
  moduleHashes: Record<TrackedSectionKey, string>;
}

export interface ModuleStorageStat {
  key: TrackedSectionKey;
  label: string;
  documentPath: string;
  itemCount: number;
  estimatedKb: number;
  version: number;
}

/**
 * Recursively removes `undefined` fields and converts non-finite numbers
 * so Firestore SDK never rejects a payload with "Unsupported field value: undefined".
 */
export function sanitizeForFirestore<T>(value: T): T {
  if (value === undefined) return null as unknown as T;
  if (value === null) return value;
  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : null) as unknown as T;
  }
  if (typeof value !== 'object') return value;
  if (value instanceof Date) return value.toISOString() as unknown as T;

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForFirestore(item)) as unknown as T;
  }

  const clean: Record<string, any> = {};
  for (const [k, v] of Object.entries(value as Record<string, any>)) {
    if (v === undefined) continue;
    clean[k] = sanitizeForFirestore(v);
  }
  return clean as T;
}

export function extractModulePayloads(data: SchoolDatabasePayload): Record<SchoolModuleKey, Record<string, any>> {
  const safeAuditLogs = Array.isArray(data.auditLogs)
    ? data.auditLogs.slice(0, MAX_AUDIT_LOGS)
    : [];

  return {
    core: sanitizeForFirestore({
      school: data.school ?? null,
      schoolYears: data.schoolYears ?? [],
      settings: data.settings ?? null,
      termLocks: data.termLocks ?? [],
      classBookApprovals: data.classBookApprovals ?? [],
    }),
    classes: sanitizeForFirestore({
      classes: data.classes ?? [],
      subjectTeachers: data.subjectTeachers ?? [],
    }),
    staff: sanitizeForFirestore({
      teachers: data.teachers ?? [],
      departments: data.departments ?? [],
    }),
    users: sanitizeForFirestore({
      users: data.users ?? [],
    }),
    organization: sanitizeForFirestore({
      seats: data.seats ?? [],
      classroomConfig: data.classroomConfig ?? null,
      classOfficers: data.classOfficers ?? [],
      parentRepresentatives: data.parentRepresentatives ?? [],
    }),
    plans: sanitizeForFirestore({
      yearlyPlan: data.yearlyPlan ?? null,
      monthlyPlans: data.monthlyPlans ?? [],
      scheduleWorkItems: data.scheduleWorkItems ?? [],
    }),
    attendance: sanitizeForFirestore({
      attendanceRecords: data.attendanceRecords ?? [],
    }),
    academic: sanitizeForFirestore({
      academicScores: data.academicScores ?? [],
      subjectTrackings: data.subjectTrackings ?? [],
    }),
    conduct: sanitizeForFirestore({
      conductRecords: data.conductRecords ?? [],
      violationRecords: data.violationRecords ?? [],
      weeklyConductLogs: data.weeklyConductLogs ?? [],
      studentProgressEntries: data.studentProgressEntries ?? [],
      studentSupportTags: data.studentSupportTags ?? [],
    }),
    activities: sanitizeForFirestore({
      classActivities: data.classActivities ?? [],
      competitionClassConfig: data.competitionClassConfig ?? null,
      groupCompetitionRecords: data.groupCompetitionRecords ?? [],
      awardRecords: data.awardRecords ?? [],
      talentProfiles: data.talentProfiles ?? [],
    }),
    reports: sanitizeForFirestore({
      semesterSummaryReports: data.semesterSummaryReports ?? [],
      yearEndSummaryReport: data.yearEndSummaryReport ?? null,
      studentSemesterComments: data.studentSemesterComments ?? [],
    }),
    audit: sanitizeForFirestore({
      auditLogs: safeAuditLogs,
    }),
  };
}

export function computeSectionHashes(data: SchoolDatabasePayload): Record<TrackedSectionKey, string> {
  const modules = extractModulePayloads(data);
  const hashes = {} as Record<TrackedSectionKey, string>;
  for (const key of SCHOOL_MODULE_KEYS) {
    hashes[key] = JSON.stringify(modules[key]);
  }
  const cleanStudents = sanitizeForFirestore(Array.isArray(data.students) ? data.students : []);
  hashes.students = JSON.stringify(cleanStudents);
  return hashes;
}

export function mergeModulePayloadIntoDatabase(
  target: SchoolDatabasePayload,
  moduleKey: SchoolModuleKey,
  payload: Record<string, any> | undefined
) {
  if (!payload || typeof payload !== 'object') return;
  switch (moduleKey) {
    case 'core':
      if (payload.school) target.school = payload.school;
      if (Array.isArray(payload.schoolYears)) target.schoolYears = payload.schoolYears;
      if (payload.settings) target.settings = payload.settings;
      if (Array.isArray(payload.termLocks)) target.termLocks = payload.termLocks;
      if (Array.isArray(payload.classBookApprovals)) target.classBookApprovals = payload.classBookApprovals;
      break;
    case 'classes':
      if (Array.isArray(payload.classes)) target.classes = payload.classes;
      if (Array.isArray(payload.subjectTeachers)) target.subjectTeachers = payload.subjectTeachers;
      break;
    case 'staff':
      if (Array.isArray(payload.teachers)) target.teachers = payload.teachers;
      if (Array.isArray(payload.departments)) target.departments = payload.departments;
      break;
    case 'users':
      if (Array.isArray(payload.users)) target.users = payload.users;
      break;
    case 'organization':
      if (Array.isArray(payload.seats)) target.seats = payload.seats;
      if (payload.classroomConfig) target.classroomConfig = payload.classroomConfig;
      if (Array.isArray(payload.classOfficers)) target.classOfficers = payload.classOfficers;
      if (Array.isArray(payload.parentRepresentatives)) target.parentRepresentatives = payload.parentRepresentatives;
      break;
    case 'plans':
      if (payload.yearlyPlan) target.yearlyPlan = payload.yearlyPlan;
      if (Array.isArray(payload.monthlyPlans)) target.monthlyPlans = payload.monthlyPlans;
      if (Array.isArray(payload.scheduleWorkItems)) target.scheduleWorkItems = payload.scheduleWorkItems;
      break;
    case 'attendance':
      if (Array.isArray(payload.attendanceRecords)) target.attendanceRecords = payload.attendanceRecords;
      break;
    case 'academic':
      if (Array.isArray(payload.academicScores)) target.academicScores = payload.academicScores;
      if (Array.isArray(payload.subjectTrackings)) target.subjectTrackings = payload.subjectTrackings;
      break;
    case 'conduct':
      if (Array.isArray(payload.conductRecords)) target.conductRecords = payload.conductRecords;
      if (Array.isArray(payload.violationRecords)) target.violationRecords = payload.violationRecords;
      if (Array.isArray(payload.weeklyConductLogs)) target.weeklyConductLogs = payload.weeklyConductLogs;
      if (Array.isArray(payload.studentProgressEntries)) target.studentProgressEntries = payload.studentProgressEntries;
      if (Array.isArray(payload.studentSupportTags)) target.studentSupportTags = payload.studentSupportTags;
      break;
    case 'activities':
      if (Array.isArray(payload.classActivities)) target.classActivities = payload.classActivities;
      if (payload.competitionClassConfig) target.competitionClassConfig = payload.competitionClassConfig;
      if (Array.isArray(payload.groupCompetitionRecords)) target.groupCompetitionRecords = payload.groupCompetitionRecords;
      if (Array.isArray(payload.awardRecords)) target.awardRecords = payload.awardRecords;
      if (Array.isArray(payload.talentProfiles)) target.talentProfiles = payload.talentProfiles;
      break;
    case 'reports':
      if (Array.isArray(payload.semesterSummaryReports)) target.semesterSummaryReports = payload.semesterSummaryReports;
      if (payload.yearEndSummaryReport) target.yearEndSummaryReport = payload.yearEndSummaryReport;
      if (Array.isArray(payload.studentSemesterComments)) target.studentSemesterComments = payload.studentSemesterComments;
      break;
    case 'audit':
      if (Array.isArray(payload.auditLogs)) target.auditLogs = payload.auditLogs;
      break;
  }
}

function buildDefaultModuleVersions(baseVersion: number): Record<TrackedSectionKey, number> {
  const map = { students: baseVersion } as Record<TrackedSectionKey, number>;
  for (const key of SCHOOL_MODULE_KEYS) {
    map[key] = baseVersion;
  }
  return map;
}

/**
 * Writes changed modules & sharded student chunks atomically to Cloud Firestore.
 * Only dirty sections are written when `previousHashes` is supplied (saving Firestore write quota).
 */
export async function saveSchoolDatabaseToFirestore(
  db: Firestore,
  data: SchoolDatabasePayload,
  options: {
    baseVersion: number;
    updatedBy?: string;
    previousMeta?: SchoolDatabaseMeta | null;
    previousHashes?: Partial<Record<TrackedSectionKey, string>>;
    forceAll?: boolean;
  }
): Promise<SaveFirestoreResult> {
  const nowIso = new Date().toISOString();
  const nextVersion = Math.max(1, (options.baseVersion || 0) + 1);
  const modulePayloads = extractModulePayloads(data);
  const cleanStudents = sanitizeForFirestore(Array.isArray(data.students) ? data.students : []);
  const nextHashes = computeSectionHashes(data);

  const prevVersions: Record<TrackedSectionKey, number> = {
    ...buildDefaultModuleVersions(Math.max(1, options.baseVersion || 1)),
    ...(options.previousMeta?.moduleVersions || {}),
  };

  const writtenSections: TrackedSectionKey[] = [];
  const prevHashes = options.previousHashes || {};

  // Prepare chunked student documents
  const studentChunks: any[][] = [];
  if (cleanStudents.length === 0) {
    studentChunks.push([]);
  } else {
    for (let i = 0; i < cleanStudents.length; i += STUDENT_CHUNK_SIZE) {
      studentChunks.push(cleanStudents.slice(i, i + STUDENT_CHUNK_SIZE));
    }
  }

  const batch = writeBatch(db);
  let opCount = 0;

  for (const key of SCHOOL_MODULE_KEYS) {
    const isDirty = options.forceAll || !prevHashes[key] || prevHashes[key] !== nextHashes[key];
    if (isDirty) {
      prevVersions[key] = nextVersion;
      writtenSections.push(key);
      batch.set(doc(db, 'school_modules', key), {
        moduleKey: key,
        version: nextVersion,
        updatedAt: nowIso,
        payload: modulePayloads[key],
      });
      opCount += 1;
    }
  }

  const studentsDirty =
    options.forceAll || !prevHashes.students || prevHashes.students !== nextHashes.students;

  const prevChunkCount = options.previousMeta?.studentChunkCount || 0;
  if (studentsDirty) {
    prevVersions.students = nextVersion;
    writtenSections.push('students');
    studentChunks.forEach((chunkItems, idx) => {
      batch.set(doc(db, 'school_student_chunks', `chunk_${idx}`), {
        chunkIndex: idx,
        version: nextVersion,
        count: chunkItems.length,
        updatedAt: nowIso,
        items: chunkItems,
      });
      opCount += 1;
    });
    // Clean up obsolete trailing chunks if student count decreased
    for (let oldIdx = studentChunks.length; oldIdx < prevChunkCount; oldIdx++) {
      batch.delete(doc(db, 'school_student_chunks', `chunk_${oldIdx}`));
      opCount += 1;
    }
  }

  const meta: SchoolDatabaseMeta = {
    schemaVersion: SCHEMA_VERSION,
    version: nextVersion,
    updatedAt: nowIso,
    updatedBy: (options.updatedBy || 'system').slice(0, 160),
    studentChunkCount: studentChunks.length,
    totalStudents: cleanStudents.length,
    totalClasses: Array.isArray(data.classes) ? data.classes.length : 0,
    moduleVersions: prevVersions,
  };

  if (opCount > 0 || options.forceAll || !options.previousMeta) {
    batch.set(doc(db, 'school_database', 'meta'), meta);
    await batch.commit();
  }

  return {
    version: nextVersion,
    updatedAt: nowIso,
    writtenSections,
    studentChunkCount: studentChunks.length,
    meta,
    moduleHashes: nextHashes,
  };
}

/**
 * Loads the full database from Cloud Firestore modular v2 collections.
 * If only legacy v1 (`school_database/main`) exists, automatically migrates it to v2.
 */
export async function loadSchoolDatabaseFromFirestore(
  db: Firestore
): Promise<LoadedFirestoreDatabase | null> {
  const metaSnap = await getDoc(doc(db, 'school_database', 'meta'));

  if (metaSnap.exists()) {
    const meta = metaSnap.data() as SchoolDatabaseMeta;
    const chunkCount = Math.max(1, meta.studentChunkCount || 1);

    const [moduleSnaps, chunkSnaps] = await Promise.all([
      Promise.all(SCHOOL_MODULE_KEYS.map((key) => getDoc(doc(db, 'school_modules', key)))),
      Promise.all(
        Array.from({ length: chunkCount }, (_, idx) =>
          getDoc(doc(db, 'school_student_chunks', `chunk_${idx}`))
        )
      ),
    ]);

    const assembled: SchoolDatabasePayload = {};
    SCHOOL_MODULE_KEYS.forEach((key, idx) => {
      const snap = moduleSnaps[idx];
      if (snap.exists()) {
        const docData = snap.data();
        mergeModulePayloadIntoDatabase(assembled, key, docData?.payload);
      }
    });

    const allStudents: any[] = [];
    chunkSnaps.forEach((snap) => {
      if (snap.exists()) {
        const items = snap.data()?.items;
        if (Array.isArray(items)) {
          allStudents.push(...items);
        }
      }
    });
    assembled.students = allStudents;

    if (Array.isArray(assembled.users) && assembled.users.length > 0) {
      return {
        version: meta.version || 1,
        updatedAt: meta.updatedAt || new Date().toISOString(),
        data: assembled,
        meta,
        moduleHashes: computeSectionHashes(assembled),
        source: 'modular_v2',
      };
    }
  }

  // Fallback & automatic migration from legacy v1 monolith (`school_database/main`)
  const legacySnap = await getDoc(doc(db, 'school_database', 'main'));
  if (!legacySnap.exists()) {
    return null;
  }

  const legacyDoc = legacySnap.data();
  const legacyData = legacyDoc?.data as SchoolDatabasePayload | undefined;
  if (!legacyData || !Array.isArray(legacyData.users) || legacyData.users.length === 0) {
    return null;
  }

  const legacyVersion = Number(legacyDoc?.version) || 1;
  try {
    const migrated = await saveSchoolDatabaseToFirestore(db, legacyData, {
      baseVersion: Math.max(0, legacyVersion - 1),
      updatedBy: 'auto-migration-v2',
      forceAll: true,
    });
    return {
      version: migrated.version,
      updatedAt: migrated.updatedAt,
      data: sanitizeForFirestore(legacyData),
      meta: migrated.meta,
      moduleHashes: migrated.moduleHashes,
      source: 'migrated_from_v1',
    };
  } catch {
    // Even if migration write fails (e.g., transient offline), return the legacy data cleanly
    const fallbackMeta: SchoolDatabaseMeta = {
      schemaVersion: SCHEMA_VERSION,
      version: legacyVersion,
      updatedAt: legacyDoc?.updatedAt || new Date().toISOString(),
      updatedBy: 'legacy-read',
      studentChunkCount: Math.max(1, Math.ceil((legacyData.students?.length || 0) / STUDENT_CHUNK_SIZE)),
      totalStudents: legacyData.students?.length || 0,
      totalClasses: legacyData.classes?.length || 0,
      moduleVersions: buildDefaultModuleVersions(legacyVersion),
    };
    return {
      version: legacyVersion,
      updatedAt: fallbackMeta.updatedAt,
      data: sanitizeForFirestore(legacyData),
      meta: fallbackMeta,
      moduleHashes: computeSectionHashes(legacyData),
      source: 'migrated_from_v1',
    };
  }
}

/**
 * Delta loader used by real-time `onSnapshot(school_database/meta)` listener:
 * Fetches ONLY the specific modules / student chunks whose version increased.
 */
export async function loadChangedModulesFromFirestore(
  db: Firestore,
  remoteMeta: SchoolDatabaseMeta,
  loadedModuleVersions: Partial<Record<TrackedSectionKey, number>>
): Promise<Partial<SchoolDatabasePayload>> {
  const partial: SchoolDatabasePayload = {};
  const remoteVersions = remoteMeta.moduleVersions || {};

  const modulesToFetch = SCHOOL_MODULE_KEYS.filter(
    (key) => (remoteVersions[key] || remoteMeta.version) > (loadedModuleVersions[key] || 0)
  );
  const needStudents =
    (remoteVersions.students || remoteMeta.version) > (loadedModuleVersions.students || 0);

  const chunkCount = Math.max(1, remoteMeta.studentChunkCount || 1);

  const [moduleSnaps, chunkSnaps] = await Promise.all([
    Promise.all(modulesToFetch.map((key) => getDoc(doc(db, 'school_modules', key)))),
    needStudents
      ? Promise.all(
          Array.from({ length: chunkCount }, (_, idx) =>
            getDoc(doc(db, 'school_student_chunks', `chunk_${idx}`))
          )
        )
      : Promise.resolve([]),
  ]);

  modulesToFetch.forEach((key, idx) => {
    const snap = moduleSnaps[idx];
    if (snap.exists()) {
      mergeModulePayloadIntoDatabase(partial, key, snap.data()?.payload);
    }
  });

  if (needStudents) {
    const allStudents: any[] = [];
    chunkSnaps.forEach((snap) => {
      if (snap.exists()) {
        const items = snap.data()?.items;
        if (Array.isArray(items)) {
          allStudents.push(...items);
        }
      }
    });
    partial.students = allStudents;
  }

  return partial;
}

const MODULE_LABELS: Record<TrackedSectionKey, string> = {
  core: 'Thông tin trường, Niên khóa & Cài đặt',
  classes: 'Danh sách Lớp học & GV bộ môn',
  students: 'Hồ sơ Học sinh (Phân mảnh tự động)',
  staff: 'Hồ sơ Giáo viên & Tổ chuyên môn',
  users: 'Tài khoản & Phân quyền đăng nhập',
  organization: 'Sơ đồ lớp, Ban cán sự & Phụ huynh',
  plans: 'Kế hoạch năm học, tháng & Lịch công tác',
  attendance: 'Dữ liệu Điểm danh chuyên cần',
  academic: 'Điểm số & Theo dõi học tập',
  conduct: 'Rèn luyện, Vi phạm & Hỗ trợ HS',
  activities: 'Thi đua, Khen thưởng & Hoạt động',
  reports: 'Báo cáo Sơ kết, Tổng kết & Nhận xét',
  audit: 'Nhật ký kiểm toán hệ thống',
};

export function computeFirestoreStorageStats(
  data: SchoolDatabasePayload,
  meta?: SchoolDatabaseMeta | null
): ModuleStorageStat[] {
  const modules = extractModulePayloads(data);
  const versions = meta?.moduleVersions || ({} as Record<TrackedSectionKey, number>);
  const stats: ModuleStorageStat[] = [];

  const getCount = (key: TrackedSectionKey): number => {
    switch (key) {
      case 'core':
        return (data.schoolYears?.length || 0) + (data.termLocks?.length || 0) + 1;
      case 'classes':
        return (data.classes?.length || 0) + (data.subjectTeachers?.length || 0);
      case 'students':
        return data.students?.length || 0;
      case 'staff':
        return (data.teachers?.length || 0) + (data.departments?.length || 0);
      case 'users':
        return data.users?.length || 0;
      case 'organization':
        return (
          (data.seats?.length || 0) +
          (data.classOfficers?.length || 0) +
          (data.parentRepresentatives?.length || 0)
        );
      case 'plans':
        return (data.monthlyPlans?.length || 0) + (data.scheduleWorkItems?.length || 0) + 1;
      case 'attendance':
        return data.attendanceRecords?.length || 0;
      case 'academic':
        return (data.academicScores?.length || 0) + (data.subjectTrackings?.length || 0);
      case 'conduct':
        return (
          (data.conductRecords?.length || 0) +
          (data.violationRecords?.length || 0) +
          (data.weeklyConductLogs?.length || 0)
        );
      case 'activities':
        return (
          (data.classActivities?.length || 0) +
          (data.groupCompetitionRecords?.length || 0) +
          (data.awardRecords?.length || 0) +
          (data.talentProfiles?.length || 0)
        );
      case 'reports':
        return (data.semesterSummaryReports?.length || 0) + (data.studentSemesterComments?.length || 0);
      case 'audit':
        return Math.min(data.auditLogs?.length || 0, MAX_AUDIT_LOGS);
    }
  };

  const orderedKeys: TrackedSectionKey[] = [
    'core',
    'classes',
    'students',
    'staff',
    'users',
    'organization',
    'plans',
    'attendance',
    'academic',
    'conduct',
    'activities',
    'reports',
    'audit',
  ];

  for (const key of orderedKeys) {
    const rawJson =
      key === 'students'
        ? JSON.stringify(sanitizeForFirestore(data.students || []))
        : JSON.stringify(modules[key]);
    const estimatedKb = Math.max(1, Math.round((rawJson.length / 1024) * 10) / 10);
    const chunkCount = Math.max(1, Math.ceil((data.students?.length || 0) / STUDENT_CHUNK_SIZE));
    stats.push({
      key,
      label: MODULE_LABELS[key],
      documentPath:
        key === 'students'
          ? `school_student_chunks/chunk_0..${chunkCount - 1}`
          : `school_modules/${key}`,
      itemCount: getCount(key),
      estimatedKb,
      version: versions[key] || meta?.version || 1,
    });
  }

  return stats;
}
