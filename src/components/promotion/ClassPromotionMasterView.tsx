import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  GraduationCap,
  Layers,
  Lock,
  Search,
  ShieldAlert,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  BulkPromotionClassPlan,
  BulkPromotionConfig,
  ClassPromotionConfig,
  GRADE_OPTIONS,
  PromotionExecutionResult,
  PromotionStudentOption,
  StudentPromotionAction,
  StudyShift,
} from '../../types';

type PromotionMode = 'bulk' | 'single';
type GradeScopeFilter = 'all' | 'primary' | 'secondary' | string;

const CREATE_NEW_YEAR_VALUE = '__CREATE_NEW__';

function suggestNextSchoolYear(sourceCode?: string) {
  const match = (sourceCode || '').trim().match(/^(\d{4})\s*-\s*(\d{4})$/);
  if (match) {
    const startYear = Number(match[1]) + 1;
    const endYear = Number(match[2]) + 1;
    return {
      code: `${startYear}-${endYear}`,
      name: `Năm học ${startYear} - ${endYear}`,
      startDate: `05/09/${startYear}`,
      endDate: `31/05/${endYear}`,
    };
  }
  const now = new Date().getFullYear();
  return {
    code: `${now}-${now + 1}`,
    name: `Năm học ${now} - ${now + 1}`,
    startDate: `05/09/${now}`,
    endDate: `31/05/${now + 1}`,
  };
}

function computeNextClassMapping(grade: string, className: string): {
  mode: 'promote' | 'graduate';
  targetGrade: string;
  targetClassName: string;
} {
  const num = parseInt(grade, 10);
  if (Number.isNaN(num)) {
    return { mode: 'promote', targetGrade: grade, targetClassName: className };
  }
  if (num >= 9) {
    return { mode: 'graduate', targetGrade: '', targetClassName: '' };
  }
  const nextGrade = String(num + 1);
  const replacedName = className.match(new RegExp(`^${num}([^0-9].*)?$`))
    ? className.replace(new RegExp(`^${num}`), nextGrade)
    : `${nextGrade}/${className.split('/')[1] || '1'}`;
  return {
    mode: 'promote',
    targetGrade: nextGrade,
    targetClassName: replacedName,
  };
}

function getStudentDupKey(st: { studentCode?: string; fullName?: string; birthDate?: string }) {
  const code = (st.studentCode || '').trim().toLowerCase();
  if (code) return `code:${code}`;
  return `name:${(st.fullName || '').trim().toLowerCase()}|${(st.birthDate || '').trim().toLowerCase()}`;
}

function sortClassesNatural(a: { grade: string; className: string }, b: { grade: string; className: string }) {
  const gDiff = (parseInt(a.grade, 10) || 0) - (parseInt(b.grade, 10) || 0);
  if (gDiff !== 0) return gDiff;
  return a.className.localeCompare(b.className, 'vi', { numeric: true });
}

export const ClassPromotionMasterView: React.FC = () => {
  const {
    currentUser,
    schoolYears,
    currentSchoolYear,
    classes,
    students,
    teachers,
    promoteClassToNewYear,
    promoteSchoolToNewYear,
    selectSchoolYear,
    selectClass,
    setActiveMenu,
  } = useApp();

  const isAdmin = currentUser?.role === 'ADMIN';

  const [mode, setMode] = useState<PromotionMode>('bulk');

  // Niên khóa nguồn & đích (dùng chung cho cả 2 chế độ)
  const [sourceYearId, setSourceYearId] = useState<string>(currentSchoolYear.id);
  const sourceYear = useMemo(
    () => schoolYears.find((y) => y.id === sourceYearId) || currentSchoolYear,
    [schoolYears, sourceYearId, currentSchoolYear]
  );

  const otherSchoolYears = useMemo(
    () => schoolYears.filter((y) => y.id !== sourceYear.id),
    [schoolYears, sourceYear.id]
  );

  const defaultNextMeta = useMemo(() => suggestNextSchoolYear(sourceYear.code), [sourceYear.code]);

  const [targetYearSelection, setTargetYearSelection] = useState<string>(() => {
    const existingNext = schoolYears.find(
      (y) => y.id !== currentSchoolYear.id && y.code === suggestNextSchoolYear(currentSchoolYear.code).code
    );
    return existingNext ? existingNext.id : CREATE_NEW_YEAR_VALUE;
  });
  const [newYearCode, setNewYearCode] = useState<string>(defaultNextMeta.code);
  const [newYearName, setNewYearName] = useState<string>(defaultNextMeta.name);
  const [newYearStartDate, setNewYearStartDate] = useState<string>(defaultNextMeta.startDate);
  const [newYearEndDate, setNewYearEndDate] = useState<string>(defaultNextMeta.endDate);

  // Tùy chọn giữ hồ sơ & chốt niên khóa
  const [keepProfiles, setKeepProfiles] = useState(true);
  const [keepParents, setKeepParents] = useState(true);
  const [keepTalents, setKeepTalents] = useState(true);
  const [keepProgressNotes, setKeepProgressNotes] = useState(true);
  const [keepGroupNumber, setKeepGroupNumber] = useState(true);
  const [setTargetYearAsCurrent, setSetTargetYearAsCurrent] = useState(false);
  const [lockSourceYear, setLockSourceYear] = useState(false);

  // Đồng bộ gợi ý năm học đích khi đổi năm học nguồn
  useEffect(() => {
    const nextMeta = suggestNextSchoolYear(sourceYear.code);
    const matchingExisting = schoolYears.find(
      (y) => y.id !== sourceYear.id && y.code.trim().toLowerCase() === nextMeta.code.toLowerCase()
    );
    if (matchingExisting) {
      setTargetYearSelection(matchingExisting.id);
    } else {
      setTargetYearSelection(CREATE_NEW_YEAR_VALUE);
      setNewYearCode(nextMeta.code);
      setNewYearName(nextMeta.name);
      setNewYearStartDate(nextMeta.startDate);
      setNewYearEndDate(nextMeta.endDate);
    }
    setPendingConfirm(false);
  }, [sourceYear.id, sourceYear.code, schoolYears]);

  // Xác định năm học đích thực tế (nếu đã tồn tại trong hệ thống)
  const resolvedExistingTargetYear = useMemo(() => {
    if (targetYearSelection !== CREATE_NEW_YEAR_VALUE) {
      return schoolYears.find((y) => y.id === targetYearSelection) || null;
    }
    const cleanCode = newYearCode.trim().toLowerCase();
    if (!cleanCode) return null;
    return schoolYears.find((y) => y.code.trim().toLowerCase() === cleanCode) || null;
  }, [targetYearSelection, newYearCode, schoolYears]);

  const targetYearDisplayLabel = resolvedExistingTargetYear
    ? resolvedExistingTargetYear.name
    : newYearName.trim() || `Năm học ${newYearCode.trim()}`;

  // Danh sách lớp thuộc năm học nguồn (sắp xếp theo khối 1 -> 9)
  const sourceClasses = useMemo(() => {
    return classes
      .filter((c) => c.schoolYearId === sourceYear.id)
      .sort(sortClassesNatural);
  }, [classes, sourceYear.id]);

  // Thống kê học sinh active theo từng lớp nguồn
  const activeStudentCountByClass = useMemo(() => {
    const map = new Map<string, number>();
    students.forEach((s) => {
      if (s.schoolYearId === sourceYear.id && s.status !== 'locked') {
        map.set(s.classId, (map.get(s.classId) || 0) + 1);
      }
    });
    return map;
  }, [students, sourceYear.id]);

  const totalStudentCountByClass = useMemo(() => {
    const map = new Map<string, number>();
    students.forEach((s) => {
      if (s.schoolYearId === sourceYear.id) {
        map.set(s.classId, (map.get(s.classId) || 0) + 1);
      }
    });
    return map;
  }, [students, sourceYear.id]);

  // Tập lớp & học sinh đã tồn tại ở năm học đích (để cảnh báo trùng / gộp lớp)
  const existingTargetClassNames = useMemo(() => {
    if (!resolvedExistingTargetYear) return new Set<string>();
    return new Set(
      classes
        .filter((c) => c.schoolYearId === resolvedExistingTargetYear.id)
        .map((c) => c.className.trim().toLowerCase())
    );
  }, [classes, resolvedExistingTargetYear]);

  const existingTargetStudentKeys = useMemo(() => {
    if (!resolvedExistingTargetYear) return new Set<string>();
    return new Set(
      students
        .filter((s) => s.schoolYearId === resolvedExistingTargetYear.id)
        .map((s) => getStudentDupKey(s))
    );
  }, [students, resolvedExistingTargetYear]);

  // ===================== CHẾ ĐỘ 1: LÊN LỚP TOÀN TRƯỜNG =====================
  const [bulkPlans, setBulkPlans] = useState<BulkPromotionClassPlan[]>([]);
  const [gradeScope, setGradeScope] = useState<GradeScopeFilter>('all');
  const [bulkSearch, setBulkSearch] = useState('');
  const [onlyNonEmptyClasses, setOnlyNonEmptyClasses] = useState(false);

  // Tự động khởi tạo bảng ánh xạ lớp toàn trường khi đổi năm học nguồn hoặc danh sách lớp thay đổi
  useEffect(() => {
    setBulkPlans((prev) => {
      const prevBySourceId = new Map(prev.map((p) => [p.sourceClassId, p]));
      return sourceClasses.map((cls) => {
        const activeCount = activeStudentCountByClass.get(cls.id) || 0;
        const existingPlan = prevBySourceId.get(cls.id);
        if (existingPlan) {
          return {
            ...existingPlan,
            studentCount: activeCount,
          };
        }
        const mapped = computeNextClassMapping(cls.grade, cls.className);
        return {
          sourceClassId: cls.id,
          sourceClassName: cls.className,
          sourceGrade: cls.grade,
          studentCount: activeCount,
          enabled: activeCount > 0,
          mode: mapped.mode,
          targetGrade: mapped.targetGrade,
          targetClassName: mapped.targetClassName,
          targetRoomNumber: cls.roomNumber || 'P.101',
          studyShift: cls.studyShift || 'Buổi sáng',
          targetHomeroomTeacherId: '',
          targetHomeroomTeacherName: 'Chưa phân công',
        };
      });
    });
  }, [sourceClasses, activeStudentCountByClass]);

  const filteredBulkPlans = useMemo(() => {
    return bulkPlans.filter((plan) => {
      const gradeNum = parseInt(plan.sourceGrade, 10) || 0;
      if (gradeScope === 'primary' && (gradeNum < 1 || gradeNum > 5)) return false;
      if (gradeScope === 'secondary' && (gradeNum < 6 || gradeNum > 9)) return false;
      if (
        gradeScope !== 'all' &&
        gradeScope !== 'primary' &&
        gradeScope !== 'secondary' &&
        plan.sourceGrade !== gradeScope
      ) {
        return false;
      }
      if (onlyNonEmptyClasses && plan.studentCount === 0) return false;
      if (bulkSearch.trim()) {
        const q = bulkSearch.trim().toLowerCase();
        const matchSource = plan.sourceClassName.toLowerCase().includes(q);
        const matchTarget = plan.targetClassName.toLowerCase().includes(q);
        if (!matchSource && !matchTarget) return false;
      }
      return true;
    });
  }, [bulkPlans, gradeScope, onlyNonEmptyClasses, bulkSearch]);

  const updateBulkPlan = (sourceClassId: string, patch: Partial<BulkPromotionClassPlan>) => {
    setBulkPlans((prev) =>
      prev.map((p) => (p.sourceClassId === sourceClassId ? { ...p, ...patch } : p))
    );
    setPendingConfirm(false);
  };

  const toggleAllVisiblePlans = (checked: boolean) => {
    const visibleIds = new Set(filteredBulkPlans.map((p) => p.sourceClassId));
    setBulkPlans((prev) =>
      prev.map((p) => (visibleIds.has(p.sourceClassId) ? { ...p, enabled: checked } : p))
    );
    setPendingConfirm(false);
  };

  const bulkSummary = useMemo(() => {
    const selected = bulkPlans.filter((p) => p.enabled);
    const promotePlans = selected.filter((p) => p.mode === 'promote');
    const graduatePlans = selected.filter((p) => p.mode === 'graduate');
    const promoteStudents = promotePlans.reduce((acc, p) => acc + p.studentCount, 0);
    const graduateStudents = graduatePlans.reduce((acc, p) => acc + p.studentCount, 0);

    let newClassCount = 0;
    let mergeClassCount = 0;
    const seenNewTargetNames = new Set<string>();
    promotePlans.forEach((p) => {
      const key = p.targetClassName.trim().toLowerCase();
      if (!key) return;
      if (existingTargetClassNames.has(key)) {
        mergeClassCount += 1;
      } else if (!seenNewTargetNames.has(key)) {
        seenNewTargetNames.add(key);
        newClassCount += 1;
      }
    });

    return {
      selectedClassesCount: selected.length,
      promoteClassesCount: promotePlans.length,
      graduateClassesCount: graduatePlans.length,
      promoteStudentsCount: promoteStudents,
      graduateStudentsCount: graduateStudents,
      newClassCount,
      mergeClassCount,
    };
  }, [bulkPlans, existingTargetClassNames]);

  // ===================== CHẾ ĐỘ 2: LÊN LỚP CHI TIẾT TỪNG LỚP =====================
  const [selectedSourceClassId, setSelectedSourceClassId] = useState<string>('');
  const [singleTargetGrade, setSingleTargetGrade] = useState<string>('');
  const [singleTargetClassName, setSingleTargetClassName] = useState<string>('');
  const [singleTargetRoom, setSingleTargetRoom] = useState<string>('P.101');
  const [singleStudyShift, setSingleStudyShift] = useState<StudyShift>('Buổi sáng');
  const [singleTeacherId, setSingleTeacherId] = useState<string>('');
  const [singleRetainClassName, setSingleRetainClassName] = useState<string>('');
  const [studentSearch, setStudentSearch] = useState<string>('');
  const [studentOptions, setStudentOptions] = useState<PromotionStudentOption[]>([]);

  // Đảm bảo selectedSourceClassId luôn hợp lệ trong sourceClasses
  useEffect(() => {
    if (sourceClasses.length === 0) {
      setSelectedSourceClassId('');
      return;
    }
    const stillExists = sourceClasses.some((c) => c.id === selectedSourceClassId);
    if (!stillExists) {
      const firstWithStudents = sourceClasses.find((c) => (totalStudentCountByClass.get(c.id) || 0) > 0);
      setSelectedSourceClassId((firstWithStudents || sourceClasses[0]).id);
    }
  }, [sourceClasses, selectedSourceClassId, totalStudentCountByClass]);

  const selectedSourceClass = useMemo(
    () => sourceClasses.find((c) => c.id === selectedSourceClassId) || null,
    [sourceClasses, selectedSourceClassId]
  );

  const selectedSourceStudents = useMemo(() => {
    if (!selectedSourceClass) return [];
    return students
      .filter((s) => s.classId === selectedSourceClass.id)
      .sort((a, b) => a.stt - b.stt);
  }, [students, selectedSourceClass]);

  // Tự động cập nhật cấu hình lớp đích và danh sách quyết định từng HS khi đổi lớp nguồn
  useEffect(() => {
    if (!selectedSourceClass) {
      setStudentOptions([]);
      return;
    }
    const mapped = computeNextClassMapping(selectedSourceClass.grade, selectedSourceClass.className);
    setSingleTargetGrade(mapped.mode === 'promote' ? mapped.targetGrade : selectedSourceClass.grade);
    setSingleTargetClassName(mapped.mode === 'promote' ? mapped.targetClassName : '');
    setSingleTargetRoom(selectedSourceClass.roomNumber || 'P.101');
    setSingleStudyShift(selectedSourceClass.studyShift || 'Buổi sáng');
    setSingleTeacherId('');
    setSingleRetainClassName(selectedSourceClass.className);

    const isGrade9 = parseInt(selectedSourceClass.grade, 10) >= 9;
    setStudentOptions(
      selectedSourceStudents.map((st) => {
        const defaultAction: StudentPromotionAction =
          st.status === 'locked'
            ? 'transfer_out'
            : isGrade9
            ? 'graduate'
            : 'promote';
        return {
          studentId: st.id,
          studentCode: st.studentCode,
          studentName: st.fullName,
          gender: st.gender,
          isPromoted: defaultAction === 'promote',
          action: defaultAction,
          notes: '',
        };
      })
    );
    setPendingConfirm(false);
  }, [selectedSourceClass, selectedSourceStudents]);

  const updateStudentAction = (studentId: string, action: StudentPromotionAction) => {
    setStudentOptions((prev) =>
      prev.map((item) =>
        item.studentId === studentId
          ? { ...item, action, isPromoted: action === 'promote' }
          : item
      )
    );
    setPendingConfirm(false);
  };

  const updateStudentNote = (studentId: string, notes: string) => {
    setStudentOptions((prev) =>
      prev.map((item) => (item.studentId === studentId ? { ...item, notes } : item))
    );
  };

  const applyActionToAllStudents = (action: StudentPromotionAction) => {
    setStudentOptions((prev) =>
      prev.map((item) => ({ ...item, action, isPromoted: action === 'promote' }))
    );
    setPendingConfirm(false);
  };

  const filteredStudentOptions = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return studentOptions;
    return studentOptions.filter(
      (item) =>
        item.studentName.toLowerCase().includes(q) ||
        (item.studentCode || '').toLowerCase().includes(q)
    );
  }, [studentOptions, studentSearch]);

  const singleSummary = useMemo(() => {
    let promote = 0;
    let retain = 0;
    let graduate = 0;
    let transferOut = 0;
    let alreadyInTarget = 0;

    studentOptions.forEach((item) => {
      const act = item.action || (item.isPromoted ? 'promote' : 'retain');
      if (act === 'promote') promote += 1;
      else if (act === 'retain') retain += 1;
      else if (act === 'graduate') graduate += 1;
      else transferOut += 1;

      const orig = selectedSourceStudents.find((s) => s.id === item.studentId);
      if (
        (act === 'promote' || act === 'retain') &&
        existingTargetStudentKeys.has(
          getStudentDupKey({
            studentCode: orig?.studentCode || item.studentCode,
            fullName: orig?.fullName || item.studentName,
            birthDate: orig?.birthDate,
          })
        )
      ) {
        alreadyInTarget += 1;
      }
    });

    return { promote, retain, graduate, transferOut, alreadyInTarget };
  }, [studentOptions, selectedSourceStudents, existingTargetStudentKeys]);

  // ===================== THỰC THI & PHẢN HỒI =====================
  const [pendingConfirm, setPendingConfirm] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [executionResult, setExecutionResult] = useState<PromotionExecutionResult | null>(null);

  const validateBeforeConfirm = () => {
    setErrorMessage(null);
    if (mode === 'bulk') {
      if (bulkSummary.selectedClassesCount === 0) {
        setErrorMessage('Vui lòng chọn ít nhất một lớp trong danh sách để thực hiện lên lớp.');
        return false;
      }
      if (bulkSummary.promoteClassesCount > 0) {
        if (targetYearSelection === CREATE_NEW_YEAR_VALUE && !newYearCode.trim()) {
          setErrorMessage('Vui lòng nhập mã năm học đích (ví dụ: 2027-2028).');
          return false;
        }
        if (resolvedExistingTargetYear?.id === sourceYear.id) {
          setErrorMessage('Năm học đích không được trùng với năm học nguồn.');
          return false;
        }
        const invalidPlan = bulkPlans.find(
          (p) => p.enabled && p.mode === 'promote' && (!p.targetClassName.trim() || !p.targetGrade.trim())
        );
        if (invalidPlan) {
          setErrorMessage(`Lớp ${invalidPlan.sourceClassName} chưa có tên lớp đích hoặc khối đích hợp lệ.`);
          return false;
        }
      }
      return true;
    } else {
      if (!selectedSourceClass) {
        setErrorMessage('Vui lòng chọn lớp nguồn.');
        return false;
      }
      if (studentOptions.length === 0) {
        setErrorMessage('Lớp nguồn hiện chưa có hồ sơ học sinh nào để thực hiện lên lớp.');
        return false;
      }
      const needsYear = singleSummary.promote > 0 || singleSummary.retain > 0;
      if (needsYear) {
        if (targetYearSelection === CREATE_NEW_YEAR_VALUE && !newYearCode.trim()) {
          setErrorMessage('Vui lòng nhập mã năm học đích (ví dụ: 2027-2028).');
          return false;
        }
        if (resolvedExistingTargetYear?.id === sourceYear.id) {
          setErrorMessage('Năm học đích không được trùng với năm học nguồn.');
          return false;
        }
      }
      if (singleSummary.promote > 0 && !singleTargetClassName.trim()) {
        setErrorMessage('Vui lòng nhập tên lớp đích cho các học sinh được lên lớp.');
        return false;
      }
      return true;
    }
  };

  const handleRequestConfirm = () => {
    setExecutionResult(null);
    if (validateBeforeConfirm()) {
      setPendingConfirm(true);
    }
  };

  const handleExecutePromotion = () => {
    setErrorMessage(null);
    const targetYearId =
      targetYearSelection === CREATE_NEW_YEAR_VALUE
        ? (resolvedExistingTargetYear?.id || '')
        : targetYearSelection;

    if (mode === 'bulk') {
      const config: BulkPromotionConfig = {
        sourceSchoolYearId: sourceYear.id,
        targetSchoolYearId: targetYearId,
        targetYearCode: resolvedExistingTargetYear?.code || newYearCode.trim(),
        targetYearName: resolvedExistingTargetYear?.name || newYearName.trim(),
        targetStartDate: resolvedExistingTargetYear?.startDate || newYearStartDate.trim(),
        targetEndDate: resolvedExistingTargetYear?.endDate || newYearEndDate.trim(),
        setTargetYearAsCurrent,
        lockSourceYear,
        keepProfiles,
        keepParents,
        keepTalents,
        keepProgressNotes,
        keepGroupNumber,
        plans: bulkPlans,
      };

      const res = promoteSchoolToNewYear(config);
      setPendingConfirm(false);
      if (res.success) {
        setExecutionResult(res);
      } else {
        setErrorMessage(res.message);
      }
    } else if (selectedSourceClass) {
      const chosenTeacher = teachers.find((t) => t.id === singleTeacherId);
      const config: ClassPromotionConfig = {
        sourceSchoolYearId: sourceYear.id,
        sourceClassId: selectedSourceClass.id,
        targetSchoolYearId: targetYearId,
        targetYearCode: resolvedExistingTargetYear?.code || newYearCode.trim(),
        targetYearName: resolvedExistingTargetYear?.name || newYearName.trim(),
        targetStartDate: resolvedExistingTargetYear?.startDate || newYearStartDate.trim(),
        targetEndDate: resolvedExistingTargetYear?.endDate || newYearEndDate.trim(),
        targetClassName: singleTargetClassName.trim(),
        targetGrade: singleTargetGrade.trim(),
        targetRoomNumber: singleTargetRoom.trim() || selectedSourceClass.roomNumber,
        studyShift: singleStudyShift,
        targetHomeroomTeacherId: chosenTeacher?.id || '',
        targetHomeroomTeacherName: chosenTeacher?.fullName || 'Chưa phân công',
        retainTargetClassName: singleRetainClassName.trim() || selectedSourceClass.className,
        setTargetYearAsCurrent,
        lockSourceYear,
        keepProfiles,
        keepParents,
        keepTalents,
        keepProgressNotes,
        keepGroupNumber,
        students: studentOptions,
      };

      const res = promoteClassToNewYear(config);
      setPendingConfirm(false);
      if (res.success) {
        setExecutionResult(res);
      } else {
        setErrorMessage(res.message);
      }
    }
  };

  // ===================== CHẶN TRUY CẬP NON-ADMIN =====================
  if (!isAdmin) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 max-w-xl mx-auto text-center space-y-4">
        <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-slate-900">Chức năng dành riêng cho Quản trị viên</h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          Chỉ tài khoản Quản trị viên (ADMIN) mới có quyền thực hiện chuyển hồ sơ học sinh lên lớp vào năm học mới.
        </p>
        <button
          onClick={() => setActiveMenu('dashboard')}
          className="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors cursor-pointer"
        >
          Quay về trang tổng quan
        </button>
      </div>
    );
  }

  const allVisibleChecked =
    filteredBulkPlans.length > 0 && filteredBulkPlans.every((p) => p.enabled);

  return (
    <div className="space-y-6 pb-8">
      {/* Header & Mode Switch */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
            <ArrowUpRight className="w-6 h-6 text-sky-600 shrink-0" />
            Lên lớp & Chuyển hồ sơ học sinh năm học mới
          </h1>
          <p className="text-sm text-slate-600">
            Sao chép và nâng khối hồ sơ học sinh sang niên khóa mới, bảo toàn toàn bộ dữ liệu lịch sử của năm học cũ.
          </p>
        </div>

        <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200 self-start lg:self-auto shrink-0">
          <button
            type="button"
            onClick={() => {
              setMode('bulk');
              setPendingConfirm(false);
              setErrorMessage(null);
            }}
            className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap flex items-center gap-2 cursor-pointer ${
              mode === 'bulk'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-4 h-4 text-sky-600" />
            Lên lớp toàn trường
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('single');
              setPendingConfirm(false);
              setErrorMessage(null);
            }}
            className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap flex items-center gap-2 cursor-pointer ${
              mode === 'single'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserCheck className="w-4 h-4 text-sky-600" />
            Chi tiết từng lớp
          </button>
        </div>
      </div>

      {/* Kết quả sau khi thực hiện thành công */}
      {executionResult && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-emerald-900">Đã thực hiện lên lớp thành công</h3>
                <p className="text-sm text-emerald-800">{executionResult.message}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setExecutionResult(null)}
              className="p-1 text-emerald-700 hover:bg-emerald-100 rounded-lg cursor-pointer"
              aria-label="Đóng thông báo"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <div className="bg-white rounded-xl border border-emerald-200/80 px-3 py-2.5">
              <div className="text-slate-500">Lớp tạo mới</div>
              <div className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                {executionResult.createdClassesCount || 0}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-emerald-200/80 px-3 py-2.5">
              <div className="text-slate-500">HS lên lớp</div>
              <div className="text-lg font-bold text-emerald-700 tabular-nums mt-0.5">
                {executionResult.promotedStudentsCount || 0}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-emerald-200/80 px-3 py-2.5">
              <div className="text-slate-500">HS ở lại lớp</div>
              <div className="text-lg font-bold text-amber-700 tabular-nums mt-0.5">
                {executionResult.retainedStudentsCount || 0}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-emerald-200/80 px-3 py-2.5">
              <div className="text-slate-500">Tốt nghiệp THCS</div>
              <div className="text-lg font-bold text-sky-700 tabular-nums mt-0.5">
                {executionResult.graduatedStudentsCount || 0}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-emerald-200/80 px-3 py-2.5">
              <div className="text-slate-500">Bỏ qua trùng lặp</div>
              <div className="text-lg font-bold text-slate-600 tabular-nums mt-0.5">
                {executionResult.skippedDuplicatesCount || 0}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            {executionResult.targetSchoolYearId &&
              executionResult.targetSchoolYearId !== currentSchoolYear.id && (
                <button
                  type="button"
                  onClick={() => {
                    selectSchoolYear(executionResult.targetSchoolYearId!);
                    if (executionResult.targetClassId) {
                      selectClass(executionResult.targetClassId);
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Chuyển sang năm học mới ngay
                </button>
              )}
            <button
              type="button"
              onClick={() => {
                if (executionResult.targetSchoolYearId) {
                  selectSchoolYear(executionResult.targetSchoolYearId);
                }
                if (executionResult.targetClassId) {
                  selectClass(executionResult.targetClassId);
                }
                setActiveMenu('students');
              }}
              className="px-3.5 py-2 rounded-xl bg-white border border-emerald-300 text-emerald-900 text-xs font-semibold hover:bg-emerald-100/60 transition-colors cursor-pointer whitespace-nowrap"
            >
              Xem hồ sơ học sinh năm học mới
            </button>
            <button
              type="button"
              onClick={() => {
                if (executionResult.targetSchoolYearId) {
                  selectSchoolYear(executionResult.targetSchoolYearId);
                }
                setActiveMenu('class-info');
              }}
              className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              Quản lý phân công GVCN lớp mới
            </button>
          </div>
        </div>
      )}

      {/* Lỗi kiểm tra */}
      {errorMessage && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-sm text-rose-800">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="p-1 text-rose-600 hover:bg-rose-100 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Bước 1: Chọn Niên khóa nguồn & Niên khóa đích */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Calendar className="w-4 h-4 text-sky-600" />
          1. Thiết lập niên khóa nguồn và niên khóa đích
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-11 gap-4 items-start">
          {/* Niên khóa nguồn */}
          <div className="lg:col-span-5 space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              Niên khóa nguồn (Năm học hiện tại cần chuyển đi)
            </label>
            <select
              value={sourceYear.id}
              onChange={(e) => setSourceYearId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              {schoolYears.map((y) => {
                const cCount = classes.filter((c) => c.schoolYearId === y.id).length;
                const sCount = students.filter((s) => s.schoolYearId === y.id && s.status !== 'locked').length;
                return (
                  <option key={y.id} value={y.id}>
                    {y.name} ({cCount} lớp • {sCount} HS đang học){y.isCurrent ? ' — Hiện hành' : ''}
                  </option>
                );
              })}
            </select>
            <p className="text-xs text-slate-500">
              Dữ liệu tại {sourceYear.name} sẽ được giữ nguyên để tra cứu lịch sử.
            </p>
          </div>

          <div className="hidden lg:flex lg:col-span-1 items-center justify-center pt-7 text-slate-400">
            <ArrowRight className="w-5 h-5" />
          </div>

          {/* Niên khóa đích */}
          <div className="lg:col-span-5 space-y-3">
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Niên khóa đích (Năm học mới tiếp nhận học sinh)
              </label>
              <select
                value={targetYearSelection}
                onChange={(e) => {
                  setTargetYearSelection(e.target.value);
                  setPendingConfirm(false);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                <option value={CREATE_NEW_YEAR_VALUE}>+ Tạo năm học mới tự động</option>
                {otherSchoolYears.map((y) => {
                  const cCount = classes.filter((c) => c.schoolYearId === y.id).length;
                  const sCount = students.filter((s) => s.schoolYearId === y.id).length;
                  return (
                    <option key={y.id} value={y.id}>
                      {y.name} (đã có {cCount} lớp • {sCount} HS)
                    </option>
                  );
                })}
              </select>
            </div>

            {targetYearSelection === CREATE_NEW_YEAR_VALUE && (
              <div className="grid grid-cols-2 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Mã năm học
                  </label>
                  <input
                    type="text"
                    value={newYearCode}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNewYearCode(val);
                      const m = val.trim().match(/^(\d{4})\s*-\s*(\d{4})$/);
                      if (m) {
                        setNewYearName(`Năm học ${m[1]} - ${m[2]}`);
                        setNewYearStartDate(`05/09/${m[1]}`);
                        setNewYearEndDate(`31/05/${m[2]}`);
                      }
                      setPendingConfirm(false);
                    }}
                    placeholder="2027-2028"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Tên hiển thị
                  </label>
                  <input
                    type="text"
                    value={newYearName}
                    onChange={(e) => setNewYearName(e.target.value)}
                    placeholder="Năm học 2027 - 2028"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Ngày khai giảng
                  </label>
                  <input
                    type="text"
                    value={newYearStartDate}
                    onChange={(e) => setNewYearStartDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Ngày bế giảng
                  </label>
                  <input
                    type="text"
                    value={newYearEndDate}
                    onChange={(e) => setNewYearEndDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                {resolvedExistingTargetYear && (
                  <p className="col-span-2 text-[11px] text-amber-700 font-medium">
                    Mã năm học "{resolvedExistingTargetYear.code}" đã tồn tại — hệ thống sẽ gộp lớp vào năm học này thay vì tạo trùng.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Tùy chọn bảo toàn hồ sơ */}
        <div className="pt-4 border-t border-slate-200/80 space-y-3">
          <div className="text-xs font-semibold text-slate-700">
            Tùy chọn kế thừa hồ sơ học sinh & trạng thái niên khóa
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs text-slate-700">
            <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={keepProfiles}
                onChange={(e) => setKeepProfiles(e.target.checked)}
                className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500"
              />
              <span>Giữ lý lịch, địa chỉ & diện chính sách</span>
            </label>
            <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={keepParents}
                onChange={(e) => setKeepParents(e.target.checked)}
                className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500"
              />
              <span>Giữ thông tin cha mẹ & liên hệ</span>
            </label>
            <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={keepTalents}
                onChange={(e) => setKeepTalents(e.target.checked)}
                className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500"
              />
              <span>Giữ năng khiếu & thành tích</span>
            </label>
            <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={keepGroupNumber}
                onChange={(e) => setKeepGroupNumber(e.target.checked)}
                className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500"
              />
              <span>Giữ nguyên phân tổ học sinh</span>
            </label>
            <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={keepProgressNotes}
                onChange={(e) => setKeepProgressNotes(e.target.checked)}
                className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500"
              />
              <span>Kế thừa lưu ý theo dõi học sinh</span>
            </label>
            <label className="flex items-center gap-2 p-2.5 rounded-xl border border-sky-200 bg-sky-50/50 hover:bg-sky-50 cursor-pointer">
              <input
                type="checkbox"
                checked={setTargetYearAsCurrent}
                onChange={(e) => setSetTargetYearAsCurrent(e.target.checked)}
                className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500"
              />
              <span className="font-medium text-sky-900">Đặt năm học mới làm hiện hành</span>
            </label>
            <label className="flex items-center gap-2 p-2.5 rounded-xl border border-amber-200 bg-amber-50/50 hover:bg-amber-50 cursor-pointer sm:col-span-2">
              <input
                type="checkbox"
                checked={lockSourceYear}
                onChange={(e) => setLockSourceYear(e.target.checked)}
                className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500"
              />
              <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span className="font-medium text-amber-900">
                Khóa sổ năm học cũ ({sourceYear.code}) sau khi hoàn tất lên lớp
              </span>
            </label>
          </div>
        </div>
      </div>

      {/* ===================== NỘI DUNG CHẾ ĐỘ 1: LÊN LỚP TOÀN TRƯỜNG ===================== */}
      {mode === 'bulk' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-slate-200 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-sky-600" />
                  2. Bảng ánh xạ lớp học toàn trường ({sourceYear.code})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Hệ thống tự động nâng khối 1→2 … 5→6 … 8→9 và đánh dấu Khối 9 tốt nghiệp THCS. Quản trị viên có thể điều chỉnh tên lớp đích hoặc GVCN trước khi thực hiện.
                </p>
              </div>

              {/* Bộ lọc nhanh */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={bulkSearch}
                    onChange={(e) => setBulkSearch(e.target.value)}
                    placeholder="Tìm lớp..."
                    className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs w-36 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <select
                  value={gradeScope}
                  onChange={(e) => setGradeScope(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="all">Tất cả khối (1–9)</option>
                  <option value="primary">Tiểu học (Khối 1–5)</option>
                  <option value="secondary">THCS (Khối 6–9)</option>
                  {GRADE_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      Riêng Khối {g}
                    </option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 px-2 py-1.5 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={onlyNonEmptyClasses}
                    onChange={(e) => setOnlyNonEmptyClasses(e.target.checked)}
                    className="w-3.5 h-3.5 rounded text-sky-600"
                  />
                  Chỉ lớp có HS
                </label>
              </div>
            </div>

            {/* Chỉ số tóm tắt trước khi chạy */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
                <div className="text-xs text-slate-500">Lớp được chọn</div>
                <div className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                  {bulkSummary.selectedClassesCount}
                  <span className="text-xs font-normal text-slate-500"> / {bulkPlans.length} lớp</span>
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
                <div className="text-xs text-slate-500">Học sinh sẽ lên lớp</div>
                <div className="text-xl font-bold text-sky-700 tabular-nums mt-0.5">
                  {bulkSummary.promoteStudentsCount}
                  <span className="text-xs font-normal text-slate-500"> HS ({bulkSummary.promoteClassesCount} lớp)</span>
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
                <div className="text-xs text-slate-500">Khối 9 tốt nghiệp THCS</div>
                <div className="text-xl font-bold text-emerald-700 tabular-nums mt-0.5">
                  {bulkSummary.graduateStudentsCount}
                  <span className="text-xs font-normal text-slate-500"> HS ({bulkSummary.graduateClassesCount} lớp)</span>
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
                <div className="text-xs text-slate-500">Lớp năm học mới</div>
                <div className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                  {bulkSummary.newClassCount}
                  <span className="text-xs font-normal text-slate-500">
                    {' '}tạo mới{bulkSummary.mergeClassCount > 0 ? ` • ${bulkSummary.mergeClassCount} gộp` : ''}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Bảng danh sách lớp */}
          <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="py-3 px-3.5 w-10 text-center">
                    <input
                      type="checkbox"
                      checked={allVisibleChecked}
                      onChange={(e) => toggleAllVisiblePlans(e.target.checked)}
                      className="w-4 h-4 rounded text-sky-600 cursor-pointer"
                      aria-label="Chọn tất cả lớp đang hiển thị"
                    />
                  </th>
                  <th className="py-3 px-3">Lớp nguồn</th>
                  <th className="py-3 px-3 text-right">Sĩ số</th>
                  <th className="py-3 px-3">Phương án</th>
                  <th className="py-3 px-3">Khối đích</th>
                  <th className="py-3 px-3">Tên lớp đích</th>
                  <th className="py-3 px-3">Phòng / Buổi</th>
                  <th className="py-3 px-3">GVCN dự kiến</th>
                  <th className="py-3 px-3">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredBulkPlans.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-slate-500">
                      Không có lớp học nào phù hợp với bộ lọc hiện tại.
                    </td>
                  </tr>
                ) : (
                  filteredBulkPlans.map((plan) => {
                    const isMerge =
                      plan.mode === 'promote' &&
                      plan.targetClassName.trim() !== '' &&
                      existingTargetClassNames.has(plan.targetClassName.trim().toLowerCase());

                    return (
                      <tr
                        key={plan.sourceClassId}
                        className={`transition-colors ${
                          plan.enabled ? 'bg-white hover:bg-slate-50/80' : 'bg-slate-50/40 text-slate-400'
                        }`}
                      >
                        <td className="py-2.5 px-3.5 text-center">
                          <input
                            type="checkbox"
                            checked={plan.enabled}
                            onChange={(e) =>
                              updateBulkPlan(plan.sourceClassId, { enabled: e.target.checked })
                            }
                            className="w-4 h-4 rounded text-sky-600 cursor-pointer"
                          />
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="font-bold text-slate-900">Lớp {plan.sourceClassName}</div>
                          <div className="text-[11px] text-slate-500">Khối {plan.sourceGrade}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              plan.studentCount > 0 ? 'text-slate-900' : 'text-slate-400'
                            }`}
                          >
                            {plan.studentCount}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {plan.mode === 'graduate' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                              <GraduationCap className="w-3.5 h-3.5" />
                              Tốt nghiệp THCS
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-sky-700 font-semibold">
                              <ArrowUpRight className="w-3.5 h-3.5" />
                              Lên lớp
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {plan.mode === 'promote' ? (
                            <select
                              disabled={!plan.enabled}
                              value={plan.targetGrade}
                              onChange={(e) =>
                                updateBulkPlan(plan.sourceClassId, { targetGrade: e.target.value })
                              }
                              className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
                            >
                              {GRADE_OPTIONS.map((g) => (
                                <option key={g} value={g}>
                                  Khối {g}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {plan.mode === 'promote' ? (
                            <input
                              type="text"
                              disabled={!plan.enabled}
                              value={plan.targetClassName}
                              onChange={(e) =>
                                updateBulkPlan(plan.sourceClassId, { targetClassName: e.target.value })
                              }
                              className="w-20 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900 disabled:bg-slate-100 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                            />
                          ) : (
                            <span className="text-slate-400">Hoàn thành cấp THCS</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {plan.mode === 'promote' ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                disabled={!plan.enabled}
                                value={plan.targetRoomNumber}
                                onChange={(e) =>
                                  updateBulkPlan(plan.sourceClassId, { targetRoomNumber: e.target.value })
                                }
                                className="w-16 px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 disabled:bg-slate-100"
                              />
                              <select
                                disabled={!plan.enabled}
                                value={plan.studyShift}
                                onChange={(e) =>
                                  updateBulkPlan(plan.sourceClassId, {
                                    studyShift: e.target.value as StudyShift,
                                  })
                                }
                                className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs text-slate-700 disabled:bg-slate-100"
                              >
                                <option value="Buổi sáng">Sáng</option>
                                <option value="Buổi chiều">Chiều</option>
                                <option value="Cả ngày">Cả ngày</option>
                              </select>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {plan.mode === 'promote' ? (
                            <select
                              disabled={!plan.enabled}
                              value={plan.targetHomeroomTeacherId || ''}
                              onChange={(e) => {
                                const t = teachers.find((item) => item.id === e.target.value);
                                updateBulkPlan(plan.sourceClassId, {
                                  targetHomeroomTeacherId: t?.id || '',
                                  targetHomeroomTeacherName: t?.fullName || 'Chưa phân công',
                                });
                              }}
                              className="w-40 px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 disabled:bg-slate-100"
                            >
                              <option value="">Chưa phân công</option>
                              {teachers.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.fullName}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {!plan.enabled ? (
                            <span className="text-slate-400">Bỏ qua</span>
                          ) : plan.mode === 'graduate' ? (
                            <span className="text-emerald-700 font-medium">Chốt tốt nghiệp</span>
                          ) : isMerge ? (
                            <span className="text-amber-700 font-medium">Gộp lớp đã có</span>
                          ) : plan.studentCount === 0 ? (
                            <span className="text-slate-500">Tạo khung lớp (0 HS)</span>
                          ) : (
                            <span className="text-sky-700 font-medium">Sẵn sàng tạo mới</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ===================== NỘI DUNG CHẾ ĐỘ 2: CHI TIẾT TỪNG LỚP ===================== */}
      {mode === 'single' && (
        <div className="space-y-5">
          {/* Chọn lớp nguồn & thiết lập lớp đích */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-sky-600" />
              2. Chọn lớp nguồn và cấu hình lớp tiếp nhận
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3.5">
              <div className="lg:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Lớp nguồn ({sourceYear.code})
                </label>
                <select
                  value={selectedSourceClassId}
                  onChange={(e) => setSelectedSourceClassId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  {sourceClasses.length === 0 ? (
                    <option value="">Chưa có lớp nào trong năm học này</option>
                  ) : (
                    sourceClasses.map((cls) => {
                      const cnt = totalStudentCountByClass.get(cls.id) || 0;
                      return (
                        <option key={cls.id} value={cls.id}>
                          Lớp {cls.className} (Khối {cls.grade} • {cnt} HS)
                        </option>
                      );
                    })
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Khối đích
                </label>
                <select
                  value={singleTargetGrade}
                  onChange={(e) => setSingleTargetGrade(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  {GRADE_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      Khối {g}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Tên lớp đích
                </label>
                <input
                  type="text"
                  value={singleTargetClassName}
                  onChange={(e) => setSingleTargetClassName(e.target.value)}
                  placeholder="VD: 8/1"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Phòng học / Buổi
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={singleTargetRoom}
                    onChange={(e) => setSingleTargetRoom(e.target.value)}
                    className="w-1/2 px-2.5 py-2 rounded-xl border border-slate-300 text-xs text-slate-900"
                  />
                  <select
                    value={singleStudyShift}
                    onChange={(e) => setSingleStudyShift(e.target.value as StudyShift)}
                    className="w-1/2 px-2 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900"
                  >
                    <option value="Buổi sáng">Sáng</option>
                    <option value="Buổi chiều">Chiều</option>
                    <option value="Cả ngày">Cả ngày</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  GVCN dự kiến
                </label>
                <select
                  value={singleTeacherId}
                  onChange={(e) => setSingleTeacherId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="">Chưa phân công</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.fullName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {singleSummary.retain > 0 && selectedSourceClass && (
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs">
                <span className="font-semibold text-amber-900">
                  Có {singleSummary.retain} học sinh ở lại lớp (Khối {selectedSourceClass.grade}):
                </span>
                <div className="flex items-center gap-2">
                  <label className="text-amber-800 whitespace-nowrap">Xếp vào lớp (năm học mới):</label>
                  <input
                    type="text"
                    value={singleRetainClassName}
                    onChange={(e) => setSingleRetainClassName(e.target.value)}
                    className="w-24 px-2.5 py-1 rounded-lg border border-amber-300 bg-white font-semibold text-slate-900"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Danh sách từng học sinh */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-5 sm:p-6 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  3. Xét duyệt chi tiết từng học sinh {selectedSourceClass ? `— Lớp ${selectedSourceClass.className}` : ''}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  Lên lớp: <strong className="text-sky-700">{singleSummary.promote}</strong> • Ở lại lớp:{' '}
                  <strong className="text-amber-700">{singleSummary.retain}</strong> • Tốt nghiệp:{' '}
                  <strong className="text-emerald-700">{singleSummary.graduate}</strong> • Chuyển trường/Nghỉ:{' '}
                  <strong className="text-slate-700">{singleSummary.transferOut}</strong>
                  {singleSummary.alreadyInTarget > 0 && (
                    <span className="text-amber-700">
                      {' '}• {singleSummary.alreadyInTarget} HS đã có ở năm học đích (sẽ tự bỏ qua)
                    </span>
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Tìm tên hoặc mã HS..."
                    className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs w-44 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                {parseInt(selectedSourceClass?.grade || '0', 10) < 9 ? (
                  <button
                    type="button"
                    onClick={() => applyActionToAllStudents('promote')}
                    className="px-2.5 py-1.5 rounded-lg border border-sky-200 bg-sky-50 text-sky-700 text-xs font-medium hover:bg-sky-100 cursor-pointer whitespace-nowrap"
                  >
                    Tất cả lên lớp
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => applyActionToAllStudents('graduate')}
                    className="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-medium hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
                  >
                    Tất cả tốt nghiệp THCS
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => applyActionToAllStudents('retain')}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 text-xs font-medium hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                >
                  Đặt ở lại lớp
                </button>
              </div>
            </div>

            <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <tr>
                    <th className="py-3 px-3.5 w-12 text-center">STT</th>
                    <th className="py-3 px-3">Mã HS</th>
                    <th className="py-3 px-3">Họ và tên</th>
                    <th className="py-3 px-3">Giới tính</th>
                    <th className="py-3 px-3">Ngày sinh</th>
                    <th className="py-3 px-3">Quyết định</th>
                    <th className="py-3 px-3">Ghi chú chuyển tiếp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStudentOptions.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-500">
                        {studentOptions.length === 0
                          ? 'Lớp nguồn chưa có hồ sơ học sinh nào.'
                          : 'Không tìm thấy học sinh phù hợp.'}
                      </td>
                    </tr>
                  ) : (
                    filteredStudentOptions.map((item, idx) => {
                      const orig = selectedSourceStudents.find((s) => s.id === item.studentId);
                      const action = item.action || (item.isPromoted ? 'promote' : 'retain');
                      const isDup = existingTargetStudentKeys.has(
                        getStudentDupKey({
                          studentCode: orig?.studentCode || item.studentCode,
                          fullName: orig?.fullName || item.studentName,
                          birthDate: orig?.birthDate,
                        })
                      );
                      const isGrade9 = parseInt(selectedSourceClass?.grade || '0', 10) >= 9;

                      return (
                        <tr key={item.studentId} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3.5 text-center text-slate-500 tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                            {orig?.studentCode || item.studentCode || '—'}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <div className="font-semibold text-slate-900">{item.studentName}</div>
                            {isDup && (
                              <div className="text-[11px] text-amber-700 font-medium">
                                Đã có hồ sơ ở năm học đích
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                            {item.gender}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 tabular-nums whitespace-nowrap">
                            {orig?.birthDate || '—'}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <select
                              value={action}
                              onChange={(e) =>
                                updateStudentAction(item.studentId, e.target.value as StudentPromotionAction)
                              }
                              className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-sky-500 ${
                                action === 'promote'
                                  ? 'border-sky-200 bg-sky-50 text-sky-800'
                                  : action === 'retain'
                                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                                  : action === 'graduate'
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                  : 'border-slate-200 bg-slate-100 text-slate-600'
                              }`}
                            >
                              {!isGrade9 && <option value="promote">Lên lớp {singleTargetClassName || ''}</option>}
                              <option value="retain">Ở lại lớp (Lưu ban)</option>
                              {isGrade9 && <option value="graduate">Tốt nghiệp THCS</option>}
                              <option value="transfer_out">Chuyển trường / Nghỉ</option>
                            </select>
                          </td>
                          <td className="py-2.5 px-3 min-w-[200px]">
                            <input
                              type="text"
                              value={item.notes || ''}
                              onChange={(e) => updateStudentNote(item.studentId, e.target.value)}
                              placeholder="Ghi chú (tùy chọn)..."
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
                            />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Thanh xác nhận & thực thi */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6">
        {!pendingConfirm ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="text-sm text-slate-700">
              {mode === 'bulk' ? (
                <span>
                  Chuẩn bị xử lý <strong className="text-slate-900 tabular-nums">{bulkSummary.selectedClassesCount} lớp</strong> ({' '}
                  <strong className="text-sky-700 tabular-nums">{bulkSummary.promoteStudentsCount} HS lên lớp</strong>
                  {bulkSummary.graduateStudentsCount > 0 && (
                    <>
                      , <strong className="text-emerald-700 tabular-nums">{bulkSummary.graduateStudentsCount} HS tốt nghiệp</strong>
                    </>
                  )}
                  ) sang <strong className="text-slate-900">{targetYearDisplayLabel}</strong>.
                </span>
              ) : (
                <span>
                  Chuẩn bị xử lý lớp <strong className="text-slate-900">{selectedSourceClass?.className || '—'}</strong>:{' '}
                  <strong className="text-sky-700 tabular-nums">{singleSummary.promote}</strong> lên lớp,{' '}
                  <strong className="text-amber-700 tabular-nums">{singleSummary.retain}</strong> ở lại lớp,{' '}
                  <strong className="text-emerald-700 tabular-nums">{singleSummary.graduate}</strong> tốt nghiệp.
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handleRequestConfirm}
              className="px-5 py-2.5 rounded-xl bg-sky-600 text-white text-sm font-semibold hover:bg-sky-700 transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowUpRight className="w-4 h-4" />
              {mode === 'bulk' ? 'Thực hiện lên lớp toàn trường' : 'Thực hiện lên lớp cho lớp này'}
            </button>
          </div>
        ) : (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1 text-sm text-amber-950">
                <p className="font-bold">Xác nhận thực hiện chuyển hồ sơ sang {targetYearDisplayLabel}</p>
                <p className="text-xs text-amber-900 leading-relaxed">
                  {mode === 'bulk'
                    ? `Hệ thống sẽ chuyển ${bulkSummary.promoteStudentsCount} học sinh (${bulkSummary.promoteClassesCount} lớp) sang ${targetYearDisplayLabel}${
                        bulkSummary.graduateStudentsCount > 0
                          ? ` và xác nhận tốt nghiệp THCS cho ${bulkSummary.graduateStudentsCount} học sinh Khối 9`
                          : ''
                      }. Các hồ sơ đã có ở năm học đích sẽ tự động được bỏ qua để tránh trùng lặp.`
                    : `Hệ thống sẽ xử lý ${studentOptions.length} học sinh của lớp ${selectedSourceClass?.className} (${singleSummary.promote} lên lớp ${singleTargetClassName}, ${singleSummary.retain} ở lại lớp, ${singleSummary.graduate} tốt nghiệp, ${singleSummary.transferOut} chuyển trường/nghỉ).`}
                  {lockSourceYear ? ` Niên khóa cũ (${sourceYear.code}) sẽ được khóa sổ sau khi hoàn tất.` : ''}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingConfirm(false)}
                className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Quay lại kiểm tra
              </button>
              <button
                type="button"
                onClick={handleExecutePromotion}
                className="px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 cursor-pointer flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                Xác nhận chuyển hồ sơ lên lớp
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
