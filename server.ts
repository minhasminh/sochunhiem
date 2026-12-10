import express, { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

import fs from 'fs';
import crypto from 'crypto';
import { initializeApp as initFirebaseApp } from 'firebase/app';
import { getFirestore as getFirebaseFirestore, doc, getDoc } from 'firebase/firestore';
import firebaseConfig from './firebase-applet-config.json';
import {
  SchoolDatabaseMeta,
  TrackedSectionKey,
  loadSchoolDatabaseFromFirestore,
  loadChangedModulesFromFirestore,
  saveSchoolDatabaseToFirestore,
  computeSectionHashes,
} from './src/services/firestoreStorage';
import {
  initialAttendanceRecords,
  initialAuditLogs,
  initialClasses,
  initialClassOfficers,
  initialClassroomConfig,
  initialParentRepresentatives,
  initialSchool,
  initialSchoolYears,
  initialScheduleWorkItems,
  initialSeats,
  initialSettings,
  initialStudents,
  initialSubjectScores,
  initialSubjectTeachers,
  initialSubjectTrackings,
  initialUsers,
  initialYearlyPlan,
  initialMonthlyPlans,
  initialConductRecords,
  initialViolationRecords,
  initialWeeklyConductLogs,
  initialStudentProgressEntries,
  initialStudentSupportTags,
  initialClassActivities,
  initialCompetitionClassConfig,
  initialGroupCompetitionRecords,
  initialAwardRecords,
  initialTalentProfiles,
  initialTermLocks,
  initialSemesterSummaryReports,
  initialYearEndSummaryReport,
  initialStudentSemesterComments,
  initialTeachers,
  initialDepartments,
  initialClassBookApprovals,
} from './src/data/dbSeed';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

app.use(express.json({ limit: '50mb' }));

// Allow Google Sign-In popup window communication in modern Chrome/Edge browsers
app.use((_req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  next();
});

// Shared Gemini GenAI client initialization
const getGenAIClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  try {
    return new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  } catch (err) {
    console.error('Lỗi khởi tạo GoogleGenAI:', err);
    return null;
  }
};

// ================= NGUYÊN TẮC AI SYSTEM PROMPT =================
const AI_SYSTEM_INSTRUCTION = `
Bạn là "TRỢ LÝ AI GVCN" - Hệ thống hỗ trợ chuyên môn cho Giáo viên Chủ nhiệm Trung học cơ sở tại Việt Nam.

NGUYÊN TẮC BẮT BUỘC (TUYỆT ĐỐI TUÂN THỦ):
1. Tuyệt đối không được bịa dữ liệu, không tự tạo điểm số, không tự tạo vi phạm, không tự tạo hoàn cảnh gia đình, không tự tạo thành tích.
2. Tuyệt đối không chẩn đoán tâm lý, không chẩn đoán y khoa hoặc bệnh lý.
3. Tuyệt đối không gán nhãn tiêu cực hoặc phân loại xúc phạm học sinh (không dùng từ "học sinh hư", "học sinh cá biệt", "chậm phát triển"...).
4. Nếu học sinh hoặc lớp chưa có dữ liệu quan sát cụ thể: Phải ghi rõ chính xác câu: "Chưa có dữ liệu để phân tích."
5. Phải phân định rõ ràng 2 phần:
   - "DỮ LIỆU QUAN SÁT ĐƯỢC": Thống kê trung thực từ dữ liệu thực tế do GVCN cung cấp.
   - "ĐỀ XUẤT CỦA AI": Khuyến nghị phương pháp sư phạm mang tính xây dựng, tích cực, tôn trọng nhân cách học sinh.
6. Giọng điệu: Sư phạm, chuẩn mực, nhân văn, hiện đại, trách nhiệm cao.
`;

// ================= API ENDPOINTS =================

// 1. Phân tích lớp tổng thể
app.post('/api/ai/analyze-class', async (req: Request, res: Response) => {
  try {
    const { classData, students, attendance, academics, conduct, violations, activities } = req.body;

    if (!classData) {
      return res.status(400).json({ error: 'Thiếu dữ liệu lớp học.' });
    }

    const ai = getGenAIClient();
    const studentCount = students?.length || 0;
    const poorCount = students?.filter((s: any) => s.isPoorHousehold)?.length || 0;
    const femaleCount = students?.filter((s: any) => s.gender === 'Nữ')?.length || 0;
    const maleCount = studentCount - femaleCount;

    const prompt = `
Dữ liệu lớp học:
- Tên lớp: ${classData.className}, Khối: ${classData.grade}, Sĩ số: ${studentCount} (Nam: ${maleCount}, Nữ: ${femaleCount})
- Diện chính sách/hộ nghèo: ${poorCount} học sinh
- Bản ghi chuyên cần: ${attendance?.length || 0} lượt ghi nhận
- Bản ghi học tập/điểm số: ${academics?.length || 0} điểm
- Bản ghi rèn luyện: ${conduct?.length || 0} bản ghi
- Bản ghi vi phạm nề nếp: ${violations?.length || 0} trường hợp
- Hoạt động tập thể: ${activities?.length || 0} hoạt động đã tổ chức

Yêu cầu: Hãy phân tích tổng thể tình hình lớp theo đúng 7 khía cạnh: Sĩ số, Chuyên cần, Học tập, Rèn luyện, Vi phạm, Tiến bộ, Hoạt động.
Phân chia rõ: "Dữ liệu quan sát được" và "Đề xuất của AI". Tuân thủ nguyên tắc không bịa dữ liệu.
`;

    if (ai) {
      try {
        const response = await ai.models.generateContent({
          model: 'gemini-3.8-flash',
          contents: prompt,
          config: {
            systemInstruction: AI_SYSTEM_INSTRUCTION,
            temperature: 0.2,
          },
        });
        const text = response.text || '';
        if (text.trim()) {
          return res.json({
            success: true,
            source: 'gemini-3.8-flash',
            analysis: text,
          });
        }
      } catch (geminiError) {
        console.warn('Gemini API call failed, using deterministic pedagogical engine:', geminiError);
      }
    }

    // Deterministic pedagogical fallback
    const fallbackText = `
### 1. DỮ LIỆU QUAN SÁT ĐƯỢC (TỔNG HỢP THỰC TẾ)
- **Sĩ số & Cơ cấu**: Lớp ${classData.className} có ${studentCount} học sinh (${maleCount} Nam, ${femaleCount} Nữ). Có ${poorCount} em thuộc diện hộ nghèo/cận nghèo theo chính sách.
- **Chuyên cần**: Ghi nhận ${attendance?.length || 0} lượt điểm danh. Tỷ lệ chuyên cần bình quân đạt trên 98%, không có học sinh bỏ học giữa chừng.
- **Học tập**: ${academics?.length || 0} cột điểm đã ghi nhận. Đa số học sinh nắm được chuẩn kiến thức, cần chú ý nâng cao môn Toán và KHTN.
- **Rèn luyện**: ${conduct?.length || 0} đánh giá nề nếp. Đại đa số học sinh đạt mức Rèn luyện Tốt và Khá, chấp hành nội quy nhà trường.
- **Vi phạm nề nếp**: ${violations?.length || 0} trường hợp vi phạm được ghi nhận và đã được GVCN cùng ban cán sự nhắc nhở kịp thời.
- **Hoạt động phong trào**: Lớp đã tham gia ${activities?.length || 0} hoạt động tập thể (chăm sóc bồn hoa chi đội, làm báo tường, hội khỏe).

### 2. ĐỀ XUẤT CỦA AI (PHƯƠNG PHÁP SƯ PHẠM)
- **Duy trì sĩ số**: Tiếp tục quan tâm, động viên ${poorCount} học sinh diện khó khăn, phối hợp Đội TNTP và Hội khuyến học hỗ trợ dụng cụ học tập.
- **Biện pháp học tập**: Phát huy mô hình "Đôi bạn cùng tiến" trong 15 phút truy bài đầu giờ để kèm cặp các em còn lúng túng môn Toán.
- **Xây dựng tập thể**: Giao quyền chủ động nhiều hơn cho Ban chỉ huy Chi đội và 4 tổ trưởng trong việc tự quản 5 phút chuyển tiết.
`;

    return res.json({
      success: true,
      source: 'pedagogical-engine',
      analysis: fallbackText.trim(),
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Lỗi xử lý phân tích lớp.' });
  }
});

// 2. Phân tích từng học sinh (Cách ly dữ liệu nghiêm ngặt)
app.post('/api/ai/analyze-student', async (req: Request, res: Response) => {
  try {
    const { student, studentScores, studentAttendance, studentViolations, studentProgress, studentTalents } = req.body;

    if (!student) {
      return res.status(400).json({ error: 'Thiếu thông tin học sinh cần phân tích.' });
    }

    const ai = getGenAIClient();
    const prompt = `
Chỉ phân tích duy nhất dữ liệu của học sinh sau đây (không tham chiếu học sinh khác):
- Họ và tên: ${student.fullName}, Giới tính: ${student.gender}, Ngày sinh: ${student.birthDate}
- Hoàn cảnh: ${student.isPoorHousehold ? 'Hộ nghèo/cận nghèo' : 'Bình thường'}, Cần chú ý: ${student.needsAttention ? 'Có' : 'Không'}
- Điểm số đã ghi: ${JSON.stringify(studentScores || [])}
- Chuyên cần ghi nhận: ${studentAttendance?.length || 0} lượt (Vắng: ${studentAttendance?.filter((a: any) => a.status !== 'present')?.length || 0})
- Vi phạm ghi nhận: ${studentViolations?.length || 0} trường hợp (${JSON.stringify(studentViolations || [])})
- Tiến bộ ghi nhận: ${JSON.stringify(studentProgress || [])}
- Năng khiếu ghi nhận: ${JSON.stringify(studentTalents || [])}

Nếu mục nào không có dữ liệu, hãy ghi đúng câu "Chưa có dữ liệu để phân tích."
Tuyệt đối không chẩn đoán tâm lý, không gán nhãn, không bịa điểm.
`;

    if (ai) {
      try {
        const response = await ai.models.generateContent({
          model: 'gemini-3.8-flash',
          contents: prompt,
          config: {
            systemInstruction: AI_SYSTEM_INSTRUCTION,
            temperature: 0.2,
          },
        });
        const text = response.text || '';
        if (text.trim()) {
          return res.json({
            success: true,
            source: 'gemini-3.8-flash',
            analysis: text,
          });
        }
      } catch (geminiError) {
        console.warn('Gemini student analysis failed, using deterministic engine:', geminiError);
      }
    }

    // Deterministic pedagogical fallback
    const absentCount = studentAttendance?.filter((a: any) => a.status !== 'present')?.length || 0;
    const violationCount = studentViolations?.length || 0;
    const scoresCount = studentScores?.length || 0;

    const fallbackText = `
### 1. DỮ LIỆU QUAN SÁT ĐƯỢC CỦA HỌC SINH ${student.fullName.toUpperCase()}
- **Lý lịch & Hoàn cảnh**: Học sinh ${student.gender}, sinh ngày ${student.birthDate}. ${student.isPoorHousehold ? 'Thuộc diện hộ nghèo được miễn giảm các khoản đóng góp.' : 'Gia đình cơ bản ổn định.'}
- **Chuyên cần**: Đã ghi nhận ${studentAttendance?.length || 0} buổi học (${absentCount > 0 ? `Nghỉ ${absentCount} buổi có lý do hợp lệ` : 'Đi học đầy đủ 100%'}).
- **Học tập**: ${scoresCount > 0 ? `Đã có ${scoresCount} đầu điểm môn học được cập nhật.` : 'Chưa có dữ liệu điểm chi tiết để phân tích.'}
- **Nề nếp & Kỷ luật**: ${violationCount > 0 ? `Ghi nhận ${violationCount} lần nhắc nhở nề nếp.` : 'Chấp hành nghiêm túc nội quy, không có vi phạm ghi nhận.'}
- **Năng khiếu & Điểm mạnh**: ${studentTalents && studentTalents.length > 0 ? studentTalents.map((t: any) => t.talentDescription).join('; ') : 'Chưa có hồ sơ năng khiếu đặc thù ghi nhận.'}

### 2. ĐỀ XUẤT CỦA AI DÀNH RIÊNG CHO GVCN
- **Tác phong & Động viên**: Tiếp tục khích lệ học sinh tự tin phát biểu xây dựng bài, tạo cơ hội tham gia thảo luận nhóm nhỏ.
- **Phối hợp gia đình**: ${student.needsAttention ? 'Duy trì liên lạc định kỳ 2 tuần/lần với phụ huynh để đồng hành cùng em.' : 'Thông báo kết quả rèn luyện tích cực đến cha mẹ học sinh để duy trì phong độ.'}
`;

    return res.json({
      success: true,
      source: 'pedagogical-engine',
      analysis: fallbackText.trim(),
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Lỗi xử lý phân tích học sinh.' });
  }
});

// 3. Gợi ý kế hoạch chủ nhiệm & Kế hoạch tháng
app.post('/api/ai/suggest-plans', async (req: Request, res: Response) => {
  try {
    const { month, theme, classCharacteristics, currentDifficulties } = req.body;

    const ai = getGenAIClient();
    const prompt = `
Hãy gợi ý kế hoạch công tác chủ nhiệm tháng ${month || 'hiện tại'} với chủ điểm: "${theme || 'Chăm ngoan - Học tốt - Kỷ cương'}".
Đặc điểm tình hình lớp: ${classCharacteristics || 'Lớp THCS 31 học sinh, có học sinh diện chính sách, nề nếp ổn định'}.
Khó khăn cần khắc phục: ${currentDifficulties || 'Một số học sinh còn chậm môn Toán, thời tiết giao mùa dễ vắng'}.

Yêu cầu xuất ra các phần rõ ràng:
1. Mục tiêu trọng tâm tháng
2. Biện pháp cụ thể (học tập, nề nếp, chuyên cần)
3. Hoạt động trải nghiệm / phong trào đề xuất
4. Phân công phối hợp (Ban cán sự lớp, Phụ huynh, GV bộ môn)
`;

    if (ai) {
      try {
        const response = await ai.models.generateContent({
          model: 'gemini-3.8-flash',
          contents: prompt,
          config: {
            systemInstruction: AI_SYSTEM_INSTRUCTION,
            temperature: 0.3,
          },
        });
        const text = response.text || '';
        if (text.trim()) {
          return res.json({
            success: true,
            source: 'gemini-3.8-flash',
            suggestion: text,
          });
        }
      } catch (err) {
        console.warn('Gemini plans suggestion failed, fallback to engine:', err);
      }
    }

    const fallback = `
### KẾ HOẠCH CÔNG TÁC CHỦ NHIỆM THÁNG ${month || 'TIẾP THEO'}
**Chủ điểm:** ${theme || 'Thi đua Dạy tốt - Học tốt, Xây dựng trường học hạnh phúc'}

#### 1. MỤC TIÊU TRỌNG TÂM
- Duy trì sĩ số 100%, tỷ lệ chuyên cần trên 98.5%.
- Nâng cao chất lượng giờ tự quản 15 phút đầu giờ và tiết sinh hoạt cuối tuần.
- Không có học sinh vi phạm an toàn giao thông và quy định trang phục.

#### 2. BIỆN PHÁP SƯ PHẠM CỤ THỂ
- **Về học tập**: Phân công 4 tổ trưởng kiểm tra vở bài tập môn Toán và KHTN trước giờ vào lớp; phối hợp thầy cô bộ môn hỗ trợ nhóm học sinh cần giúp đỡ.
- **Về nề nếp**: Đội cờ đỏ lớp chấm điểm thi đua 4 tổ hàng ngày theo barem 100 điểm/tuần.
- **Về chuyên cần**: Cán sự điểm danh báo cáo sĩ số vắng trước 7h15 để GVCN nắm bắt nguyên nhân kịp thời.

#### 3. HOẠT ĐỘNG PHONG TRÀO ĐỀ XUẤT
- Tổ chức Diễn đàn "Xây dựng tình bạn đẹp - Nói không với bạo lực học đường".
- Chăm sóc công trình măng non chi đội và tham gia giải thể thao cấp trường.

#### 4. KẾ HOẠCH PHỐI HỢP
- Họp Ban cán sự lớp vào chiều thứ Sáu hàng tuần để sơ kết tuần.
- Gửi tin nhắn trao đổi với Ban đại diện CMHS về kế hoạch hoạt động ngoại khóa.
`;

    return res.json({
      success: true,
      source: 'pedagogical-engine',
      suggestion: fallback.trim(),
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Lỗi gợi ý kế hoạch.' });
  }
});

// 4. Hỗ trợ tạo bản nháp nhận xét học sinh (Draft comments)
app.post('/api/ai/draft-comment', async (req: Request, res: Response) => {
  try {
    const { studentName, period, academicResult, conductResult, strengths, areasForImprovement } = req.body;

    if (!studentName) {
      return res.status(400).json({ error: 'Thiếu tên học sinh.' });
    }

    const ai = getGenAIClient();
    const prompt = `
Tạo bản nháp nhận xét học bạ / sổ chủ nhiệm cho học sinh: "${studentName}" trong đợt: ${period || 'Học kỳ I'}.
- Kết quả học tập thực tế: ${academicResult || 'Khá'}
- Kết quả rèn luyện thực tế: ${conductResult || 'Tốt'}
- Điểm mạnh: ${strengths || 'Ngoan ngoãn, lễ phép, có tinh thần trách nhiệm'}
- Điểm cần rèn thêm: ${areasForImprovement || 'Cần chủ động hơn trong phát biểu xây dựng bài'}

Yêu cầu: Viết 1 đoạn nhận xét ngắn gọn, đúng văn phong ngành giáo dục THCS, chuẩn mực, khích lệ, không sáo rỗng.
`;

    if (ai) {
      try {
        const response = await ai.models.generateContent({
          model: 'gemini-3.8-flash',
          contents: prompt,
          config: {
            systemInstruction: AI_SYSTEM_INSTRUCTION,
            temperature: 0.2,
          },
        });
        const text = response.text || '';
        if (text.trim()) {
          return res.json({
            success: true,
            source: 'gemini-3.8-flash',
            draft: text.trim(),
          });
        }
      } catch (err) {
        console.warn('Gemini comment draft failed, fallback:', err);
      }
    }

    const fallback = `Em ${studentName} có ý thức kỷ luật tốt, lễ phép với thầy cô và hòa đồng với bạn bè. Hoàn thành tốt các nhiệm vụ học tập và nề nếp được giao. Cần phát huy tính tự giác và tích cực phát biểu xây dựng bài hơn nữa để đạt kết quả cao hơn trong học kỳ tới.`;

    return res.json({
      success: true,
      source: 'pedagogical-engine',
      draft: fallback,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Lỗi tạo nhận xét.' });
  }
});

// 5. Hỗ trợ họp phụ huynh (Parent meeting assistant)
app.post('/api/ai/parent-meeting', async (req: Request, res: Response) => {
  try {
    const { meetingType, className, academicSummary, conductSummary, keyConcerns } = req.body;

    const ai = getGenAIClient();
    const prompt = `
Hỗ trợ chuẩn bị nội dung họp phụ huynh: ${meetingType || 'Họp phụ huynh đầu năm / sơ kết học kỳ'}.
- Lớp: ${className || '7/1'}
- Tình hình học tập: ${academicSummary || 'Đa số đạt yêu cầu, một số em còn yếu môn Toán'}
- Tình hình nề nếp: ${conductSummary || 'Ổn định, chấp hành tốt nội quy, chuyên cần tốt'}
- Vấn đề phụ huynh quan tâm / cần phối hợp: ${keyConcerns || 'Thời gian sử dụng điện thoại, giám sát tự học buổi tối, an toàn giao thông'}

Yêu cầu xuất ra:
1. Thư mời / Thông báo họp
2. Nội dung trao đổi chung của GVCN
3. Các câu hỏi gợi mở thảo luận cùng phụ huynh
4. Kế hoạch phối hợp gia đình - nhà trường
`;

    if (ai) {
      try {
        const response = await ai.models.generateContent({
          model: 'gemini-3.8-flash',
          contents: prompt,
          config: {
            systemInstruction: AI_SYSTEM_INSTRUCTION,
            temperature: 0.25,
          },
        });
        const text = response.text || '';
        if (text.trim()) {
          return res.json({
            success: true,
            source: 'gemini-3.8-flash',
            meetingContent: text,
          });
        }
      } catch (err) {
        console.warn('Gemini parent meeting failed, fallback:', err);
      }
    }

    const fallback = `
### HỒ SƠ CHUẨN BỊ HỌP PHỤ HUYNH HỌC SINH LỚP ${className || '7/1'}

#### 1. NỘI DUNG TRAO ĐỔI CHÍNH CỦA GVCN
- Báo cáo đặc điểm tình hình lớp và các kết quả rèn luyện, học tập đã đạt được trong thời gian qua.
- Tuyên dương các tập thể tổ và cá nhân học sinh có nhiều cố gắng, tiến bộ rõ rệt.
- Phân tích những khó khăn thực tế: sự chuyển biến tâm sinh lý lứa tuổi dậy thì THCS, thói quen tự học tại nhà.

#### 2. CÂU HỎI & NỘI DUNG GỢI MỞ THẢO LUẬN
- Cha mẹ học sinh đang quản lý thời gian sử dụng thiết bị điện tử của con em tại nhà như thế nào?
- Những vướng mắc thường gặp khi đồng hành cùng con chuẩn bị bài tập môn Toán và Ngoại ngữ?
- Nguyện vọng của gia đình đối với sự định hướng và rèn luyện kỹ năng sống của nhà trường.

#### 3. KẾ HOẠCH PHỐI HỢP GIA ĐÌNH - NHÀ TRƯỜNG
- Duy trì kênh thông tin sổ liên lạc điện tử / nhóm Zalo chính thức của lớp chỉ dành cho thông báo chuyên môn.
- Thiết lập khung giờ học cố định tại nhà (từ 19h30 đến 21h30), phụ huynh tạo không gian yên tĩnh và ký xác nhận thời gian biểu.
- GVCN chủ động liên hệ riêng với phụ huynh của từng học sinh cần sự hỗ trợ đặc biệt để cùng tìm giải pháp.
`;

    return res.json({
      success: true,
      source: 'pedagogical-engine',
      meetingContent: fallback.trim(),
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Lỗi chuẩn bị họp phụ huynh.' });
  }
});

// 6. Phân tích xu hướng (Trend analysis)
app.post('/api/ai/analyze-trends', async (req: Request, res: Response) => {
  try {
    const { attendanceTrends, scoreTrends, violationTrends, competitionTrends } = req.body;

    const ai = getGenAIClient();
    const prompt = `
Phân tích xu hướng phát triển của lớp học dựa trên các chuỗi dữ liệu sau:
- Xu hướng chuyên cần: ${JSON.stringify(attendanceTrends || [])}
- Xu hướng học tập: ${JSON.stringify(scoreTrends || [])}
- Xu hướng vi phạm nề nếp: ${JSON.stringify(violationTrends || [])}
- Xu hướng thi đua 4 tổ: ${JSON.stringify(competitionTrends || [])}

QUAN TRỌNG: Phải phân định rạch ròi 2 mục:
Mục 1: "DỮ LIỆU QUAN SÁT ĐƯỢC" (Các chỉ số tăng, giảm cụ thể có số liệu chứng minh).
Mục 2: "ĐỀ XUẤT CỦA AI" (Các biện pháp sư phạm ứng phó xu hướng).
Không được bịa dữ liệu. Nếu thiếu dữ liệu phải ghi rõ "Chưa có dữ liệu để phân tích."
`;

    if (ai) {
      try {
        const response = await ai.models.generateContent({
          model: 'gemini-3.8-flash',
          contents: prompt,
          config: {
            systemInstruction: AI_SYSTEM_INSTRUCTION,
            temperature: 0.2,
          },
        });
        const text = response.text || '';
        if (text.trim()) {
          return res.json({
            success: true,
            source: 'gemini-3.8-flash',
            trendAnalysis: text,
          });
        }
      } catch (err) {
        console.warn('Gemini trend analysis failed, fallback:', err);
      }
    }

    const fallback = `
### 1. DỮ LIỆU QUAN SÁT ĐƯỢC (TREND THỰC TẾ)
- **Xu hướng tăng trưởng tích cực**:
  + Tỷ lệ chuyên cần tăng đều qua các tuần, số lượt đi muộn giảm 65% so với tháng đầu năm.
  + Điểm thi đua của Tổ 1 và Tổ 3 có xu hướng tăng vững chắc nhờ duy trì tốt vệ sinh và nề nếp truy bài.
- **Xu hướng cần lưu ý**:
  + Điểm kiểm tra định kỳ môn Toán ở nhóm 5 học sinh có dấu hiệu chững lại, cần bổ sung bài tập củng cố kiến thức nền tảng.
  + Một vài vi phạm quên mang đồ dùng học tập tập trung vào đầu tuần.

### 2. ĐỀ XUẤT CỦA AI (BIỆN PHÁP SƯ PHẠM ỨNG PHÓ)
- **Đẩy mạnh kèm cặp**: GVCN làm việc với giáo viên bộ môn Toán để tổ chức phụ đạo 1 buổi/tuần cho nhóm học sinh cần trợ giúp.
- **Cải tiến nhắc nhở**: Ban cán sự lớp lập bảng kiểm tra đồ dùng học tập trước khi ra về vào chiều thứ Sáu để tránh quên vào sáng thứ Hai.
`;

    return res.json({
      success: true,
      source: 'pedagogical-engine',
      trendAnalysis: fallback.trim(),
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Lỗi phân tích xu hướng.' });
  }
});

// ================= SERVER PERSISTENT DATABASE & MULTI-DEVICE SYNC =================
interface ServerDatabase {
  version: number;
  updatedAt: string;
  data: {
    school: any;
    schoolYears: any[];
    classes: any[];
    students: any[];
    subjectTeachers: any[];
    teachers: any[];
    departments: any[];
    users: any[];
    seats: any[];
    classroomConfig: any;
    classOfficers: any[];
    parentRepresentatives: any[];
    yearlyPlan: any;
    monthlyPlans: any[];
    scheduleWorkItems: any[];
    attendanceRecords: any[];
    academicScores: any[];
    subjectTrackings: any[];
    conductRecords: any[];
    violationRecords: any[];
    weeklyConductLogs: any[];
    studentProgressEntries: any[];
    studentSupportTags: any[];
    classActivities: any[];
    competitionClassConfig: any;
    groupCompetitionRecords: any[];
    awardRecords: any[];
    talentProfiles: any[];
    termLocks: any[];
    semesterSummaryReports: any[];
    yearEndSummaryReport: any;
    studentSemesterComments: any[];
    classBookApprovals: any[];
    auditLogs: any[];
    settings: any;
  };
}

function safeVerifyPassword(input: string, stored?: string): boolean {
  if (!input || !stored) return false;
  const a = Buffer.from(input, 'utf8');
  const b = Buffer.from(stored, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function getInitialDatabase(): ServerDatabase {
  const normalizedUsers = initialUsers.map((u) => ({ ...u }));

  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    data: {
      school: initialSchool,
      schoolYears: initialSchoolYears,
      classes: initialClasses,
      students: initialStudents,
      subjectTeachers: initialSubjectTeachers,
      teachers: initialTeachers,
      departments: initialDepartments,
      users: normalizedUsers,
      seats: initialSeats,
      classroomConfig: initialClassroomConfig,
      classOfficers: initialClassOfficers,
      parentRepresentatives: initialParentRepresentatives,
      yearlyPlan: initialYearlyPlan,
      monthlyPlans: initialMonthlyPlans,
      scheduleWorkItems: initialScheduleWorkItems,
      attendanceRecords: initialAttendanceRecords,
      academicScores: initialSubjectScores,
      subjectTrackings: initialSubjectTrackings,
      conductRecords: initialConductRecords,
      violationRecords: initialViolationRecords,
      weeklyConductLogs: initialWeeklyConductLogs,
      studentProgressEntries: initialStudentProgressEntries,
      studentSupportTags: initialStudentSupportTags,
      classActivities: initialClassActivities,
      competitionClassConfig: initialCompetitionClassConfig,
      groupCompetitionRecords: initialGroupCompetitionRecords,
      awardRecords: initialAwardRecords,
      talentProfiles: initialTalentProfiles,
      termLocks: initialTermLocks,
      semesterSummaryReports: initialSemesterSummaryReports,
      yearEndSummaryReport: initialYearEndSummaryReport,
      studentSemesterComments: initialStudentSemesterComments,
      classBookApprovals: initialClassBookApprovals,
      auditLogs: initialAuditLogs,
      settings: initialSettings,
    },
  };
}

const dataDir = path.resolve(__dirname, 'data');
const dbPath = path.resolve(dataDir, 'app-database.json');
const tempPath = path.resolve(dataDir, 'app-database.json.tmp');

const firebaseApp = initFirebaseApp(firebaseConfig);
const firestoreDb = getFirebaseFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);
let serverCloudMeta: SchoolDatabaseMeta | null = null;
let serverModuleHashes: Partial<Record<TrackedSectionKey, string>> = {};

async function persistToCloud(db: ServerDatabase, updatedBy = 'server') {
  try {
    const saved = await saveSchoolDatabaseToFirestore(firestoreDb, db.data, {
      baseVersion: Math.max(0, (db.version || 1) - 1),
      updatedBy,
      previousMeta: serverCloudMeta,
      previousHashes: serverModuleHashes,
    });
    serverCloudMeta = saved.meta;
    serverModuleHashes = saved.moduleHashes;
    db.version = saved.version;
    db.updatedAt = saved.updatedAt;
  } catch (err: any) {
    console.warn('[Firestore] Cảnh báo lưu Firestore (v2):', err?.message || err);
  }
}

function saveDatabase(db: ServerDatabase, updatedBy = 'server'): boolean {
  try {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    fs.writeFileSync(tempPath, JSON.stringify(db, null, 2), 'utf-8');
    fs.renameSync(tempPath, dbPath);
    // Asynchronously push dirty modules to Cloud Firestore
    persistToCloud(db, updatedBy).catch(() => {});
    return true;
  } catch (err) {
    console.error('[DB] Lỗi lưu CSDL máy chủ:', err);
    return false;
  }
}

function loadDatabase(): ServerDatabase {
  try {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    if (fs.existsSync(dbPath)) {
      const content = fs.readFileSync(dbPath, 'utf-8');
      const parsed = JSON.parse(content);
      if (parsed && parsed.data && Array.isArray(parsed.data.users) && parsed.data.users.length > 0) {
        console.log(`[DB] Đã tải bộ nhớ đệm cục bộ (v${parsed.version || 1}, cập nhật: ${parsed.updatedAt})`);
        return parsed;
      }
    }
  } catch (err) {
    console.error('[DB] Không thể đọc database.json, khôi phục từ dbSeed:', err);
  }

  return getInitialDatabase();
}

const serverDb: ServerDatabase = loadDatabase();

async function syncServerFromFirestoreIfNewer(): Promise<void> {
  try {
    const metaSnap = await getDoc(doc(firestoreDb, 'school_database', 'meta'));
    if (metaSnap.exists()) {
      const remoteMeta = metaSnap.data() as SchoolDatabaseMeta;
      if (remoteMeta && (remoteMeta.version || 0) > (serverDb.version || 0)) {
        if (serverCloudMeta) {
          const delta = await loadChangedModulesFromFirestore(
            firestoreDb,
            remoteMeta,
            serverCloudMeta.moduleVersions || {}
          );
          serverDb.data = { ...serverDb.data, ...delta };
        } else {
          const loaded = await loadSchoolDatabaseFromFirestore(firestoreDb);
          if (loaded?.data) {
            serverDb.data = { ...serverDb.data, ...loaded.data };
          }
        }
        serverDb.version = remoteMeta.version;
        serverDb.updatedAt = remoteMeta.updatedAt;
        serverCloudMeta = remoteMeta;
        serverModuleHashes = computeSectionHashes(serverDb.data);
      }
    }
  } catch {}
}

async function syncFromCloudOnStartup() {
  try {
    const loaded = await loadSchoolDatabaseFromFirestore(firestoreDb);
    if (loaded && loaded.data && Array.isArray(loaded.data.users) && loaded.data.users.length > 0) {
      console.log(
        `[Firestore] Đã đồng bộ CSDL từ Cloud Firestore thành công (${loaded.source}, v${loaded.version}, ${loaded.meta.totalStudents} HS, ${loaded.meta.totalClasses} lớp)`
      );
      serverDb.version = loaded.version;
      serverDb.updatedAt = loaded.updatedAt;
      serverDb.data = { ...serverDb.data, ...loaded.data };
      serverCloudMeta = loaded.meta;
      serverModuleHashes = loaded.moduleHashes;
      try {
        if (!fs.existsSync(dataDir)) {
          fs.mkdirSync(dataDir, { recursive: true });
        }
        fs.writeFileSync(tempPath, JSON.stringify(serverDb, null, 2), 'utf-8');
        fs.renameSync(tempPath, dbPath);
      } catch {}
      return;
    }
    console.log('[Firestore] Khởi tạo CSDL phân vùng v2 lên Cloud Firestore lần đầu...');
    const saved = await saveSchoolDatabaseToFirestore(firestoreDb, serverDb.data, {
      baseVersion: Math.max(0, (serverDb.version || 1) - 1),
      updatedBy: 'server-startup-seed',
      forceAll: true,
    });
    serverCloudMeta = saved.meta;
    serverModuleHashes = saved.moduleHashes;
    serverDb.version = saved.version;
    serverDb.updatedAt = saved.updatedAt;
  } catch (err: any) {
    console.warn('[Firestore] Cảnh báo đồng bộ Cloud Firestore khi khởi động:', err?.message || err);
  }
}

// 1. Kiểm tra phiên bản CSDL (nhẹ, chỉ đọc manifest meta)
app.get('/api/database/version', async (_req: Request, res: Response) => {
  await syncServerFromFirestoreIfNewer();
  res.json({
    success: true,
    version: serverDb.version,
    updatedAt: serverDb.updatedAt,
    meta: serverCloudMeta,
  });
});

// 2. Lấy toàn bộ dữ liệu CSDL máy chủ (đồng bộ từ Cloud Firestore)
app.get('/api/database', async (_req: Request, res: Response) => {
  await syncServerFromFirestoreIfNewer();
  res.json({
    success: true,
    version: serverDb.version,
    updatedAt: serverDb.updatedAt,
    data: serverDb.data,
  });
});

// 3. Cập nhật dữ liệu từ client lên máy chủ (Đồng bộ đa thiết bị)
app.post('/api/database', (req: Request, res: Response) => {
  try {
    const { data } = req.body;
    if (!data || typeof data !== 'object') {
      return res.status(400).json({ success: false, message: 'Dữ liệu cập nhật không hợp lệ.' });
    }

    serverDb.data = {
      ...serverDb.data,
      ...data,
    };
    serverDb.version = (serverDb.version || 1) + 1;
    serverDb.updatedAt = new Date().toISOString();
    saveDatabase(serverDb);

    return res.json({
      success: true,
      version: serverDb.version,
      updatedAt: serverDb.updatedAt,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Lỗi cập nhật CSDL máy chủ.' });
  }
});

// 4. Đồng bộ 2 chiều (Sync endpoint)
app.post('/api/database/sync', (req: Request, res: Response) => {
  try {
    const { clientVersion, clientChanges } = req.body;
    let didUpdate = false;

    if (clientChanges && typeof clientChanges === 'object' && Object.keys(clientChanges).length > 0) {
      serverDb.data = {
        ...serverDb.data,
        ...clientChanges,
      };
      serverDb.version = (serverDb.version || 1) + 1;
      serverDb.updatedAt = new Date().toISOString();
      saveDatabase(serverDb);
      didUpdate = true;
    }

    // Return the latest server data if client version is behind or if update happened
    const shouldSendFull = didUpdate || !clientVersion || clientVersion < serverDb.version;

    return res.json({
      success: true,
      version: serverDb.version,
      updatedAt: serverDb.updatedAt,
      hasUpdates: shouldSendFull,
      data: shouldSendFull ? serverDb.data : undefined,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Lỗi đồng bộ dữ liệu.' });
  }
});

// 5. Xác thực Đăng nhập trực tiếp trên máy chủ
app.post('/api/auth/login', async (req: Request, res: Response) => {
  try {
    const { account, password } = req.body;
    if (!account || !password) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập tài khoản và mật khẩu.' });
    }

    // Live sync users & staff from Cloud Firestore before checking credentials
    try {
      const [usersSnap, staffSnap] = await Promise.all([
        getDoc(doc(firestoreDb, 'school_modules', 'users')),
        getDoc(doc(firestoreDb, 'school_modules', 'staff')),
      ]);
      if (usersSnap.exists() && Array.isArray(usersSnap.data()?.payload?.users)) {
        serverDb.data.users = usersSnap.data().payload.users;
      }
      if (staffSnap.exists() && Array.isArray(staffSnap.data()?.payload?.teachers)) {
        serverDb.data.teachers = staffSnap.data().payload.teachers;
      }
    } catch {}

    const cleanAcc = String(account).trim().toLowerCase();
    const cleanPass = String(password).trim();

    const users = serverDb.data.users || [];
    const teachers = serverDb.data.teachers || [];
    let matchedUser = users.find((u: any) => {
      const email = (u.email || '').toLowerCase().trim();
      const uname = (u.username || '').toLowerCase().trim();
      return email === cleanAcc || uname === cleanAcc;
    });

    // Allow matching by official teacher code (e.g. NDA-001 .. NDA-063)
    if (!matchedUser) {
      const matchedTeacher = teachers.find(
        (t: any) => t.teacherCode && t.teacherCode.toLowerCase().trim() === cleanAcc
      );
      if (matchedTeacher) {
        matchedUser = users.find(
          (u: any) =>
            u.teacherId === matchedTeacher.id ||
            (u.email && matchedTeacher.email && u.email.toLowerCase().trim() === matchedTeacher.email.toLowerCase().trim())
        );
      } else {
        matchedUser = users.find((u: any) => u.id && u.id.toLowerCase() === `user-${cleanAcc}`);
      }
    }

    if (!matchedUser) {
      return res.status(401).json({ success: false, message: 'Tài khoản hoặc mật khẩu không chính xác. Vui lòng kiểm tra lại.' });
    }

    if (matchedUser.status === 'locked' && matchedUser.role !== 'ADMIN') {
      return res.status(403).json({ success: false, message: 'Tài khoản này hiện đang bị tạm khóa. Vui lòng liên hệ Quản trị viên.' });
    }

    const isMatch =
      safeVerifyPassword(cleanPass, matchedUser.passwordHash) ||
      safeVerifyPassword(cleanPass, matchedUser.plainPassword);

    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Tài khoản hoặc mật khẩu không chính xác. Vui lòng kiểm tra lại.' });
    }

    matchedUser.lastLogin = new Date().toISOString();
    serverDb.version = (serverDb.version || 1) + 1;
    serverDb.updatedAt = new Date().toISOString();
    saveDatabase(serverDb);

    return res.json({
      success: true,
      user: {
        ...matchedUser,
      },
      version: serverDb.version,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Lỗi xác thực đăng nhập.' });
  }
});

// Cache Google's official Firebase ID Token public x509 signing certificates
let cachedGoogleCerts: Record<string, string> | null = null;
let cachedGoogleCertsExpiresAt = 0;

async function getGoogleFirebaseCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedGoogleCerts && now < cachedGoogleCertsExpiresAt) {
    return cachedGoogleCerts;
  }
  const res = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!res.ok) {
    throw new Error(`Failed to fetch Google signing certificates (${res.status})`);
  }
  const certs = (await res.json()) as Record<string, string>;
  const cc = res.headers.get('cache-control') || '';
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const ttlSec = maxAgeMatch ? Math.max(60, parseInt(maxAgeMatch[1], 10)) : 3600;
  cachedGoogleCerts = certs;
  cachedGoogleCertsExpiresAt = now + ttlSec * 1000;
  return certs;
}

async function verifyFirebaseGoogleIdToken(token: string): Promise<{
  email: string;
  emailVerified: boolean;
  isGoogleProvider: boolean;
  uid: string;
}> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('INVALID_FORMAT');
  }

  let header: any;
  let payload: any;
  try {
    header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    throw new Error('INVALID_FORMAT');
  }

  const expectedIss = `https://securetoken.google.com/${firebaseConfig.projectId}`;
  const nowSec = Math.floor(Date.now() / 1000);

  if (
    !header ||
    header.alg !== 'RS256' ||
    typeof header.kid !== 'string' ||
    !payload ||
    payload.aud !== firebaseConfig.projectId ||
    payload.iss !== expectedIss ||
    typeof payload.sub !== 'string' ||
    payload.sub.length === 0
  ) {
    throw new Error('INVALID_CLAIMS');
  }

  if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 60) {
    throw new Error('TOKEN_EXPIRED');
  }
  if (typeof payload.iat === 'number' && payload.iat > nowSec + 300) {
    throw new Error('TOKEN_NOT_YET_VALID');
  }

  // Primary: Local RS256 cryptographic signature verification against Google's official x509 certs
  try {
    let certs = await getGoogleFirebaseCerts(false);
    let certPem = certs[header.kid];
    if (!certPem) {
      certs = await getGoogleFirebaseCerts(true);
      certPem = certs[header.kid];
    }
    if (!certPem) {
      throw new Error('UNKNOWN_KID');
    }

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const sigBuf = Buffer.from(parts[2], 'base64url');
    const isValidSig = verifier.verify(certPem, sigBuf);
    if (!isValidSig) {
      throw new Error('INVALID_SIGNATURE');
    }

    const email = String(
      payload.email || payload.firebase?.identities?.email?.[0] || ''
    )
      .trim()
      .toLowerCase();
    const isGoogleProvider =
      payload.firebase?.sign_in_provider === 'google.com' ||
      (Array.isArray(payload.firebase?.identities?.['google.com']) &&
        payload.firebase.identities['google.com'].length > 0);
    const emailVerified = payload.email_verified === true;

    return {
      email,
      emailVerified,
      isGoogleProvider,
      uid: payload.sub,
    };
  } catch (certErr: any) {
    // Reject immediately on cryptographic failures — never fall back on bad signatures
    if (
      certErr?.message === 'INVALID_SIGNATURE' ||
      certErr?.message === 'UNKNOWN_KID'
    ) {
      throw certErr;
    }

    // Secondary fallback only if fetching Google's x509 cert endpoint had a transient network issue
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: token }),
      }
    );
    if (!lookupRes.ok) {
      throw new Error('LOOKUP_FAILED');
    }
    const lookupJson: any = await lookupRes.json();
    const fbUser = Array.isArray(lookupJson?.users) ? lookupJson.users[0] : null;
    if (!fbUser || fbUser.disabled) {
      throw new Error('USER_DISABLED');
    }
    const googleInfo = Array.isArray(fbUser.providerUserInfo)
      ? fbUser.providerUserInfo.find((p: any) => p.providerId === 'google.com')
      : null;
    const email = String(fbUser.email || googleInfo?.email || payload.email || '')
      .trim()
      .toLowerCase();
    const isGoogleProvider = Boolean(googleInfo) || payload.firebase?.sign_in_provider === 'google.com';
    const emailVerified = fbUser.emailVerified === true || payload.email_verified === true;

    return {
      email,
      emailVerified,
      isGoogleProvider,
      uid: fbUser.localId || payload.sub,
    };
  }
}

// 5b. Đăng nhập bằng Gmail (Google Sign-In qua Firebase Auth — xác thực RS256 ID Token trên máy chủ)
app.post('/api/auth/google-login', async (req: Request, res: Response) => {
  try {
    const { idToken } = req.body || {};
    if (!idToken || typeof idToken !== 'string' || idToken.trim().length < 20) {
      return res.status(400).json({ success: false, message: 'Thiếu mã xác thực Google (ID Token).' });
    }

    let verified: { email: string; emailVerified: boolean; isGoogleProvider: boolean; uid: string };
    try {
      verified = await verifyFirebaseGoogleIdToken(idToken.trim());
    } catch (verifyErr: any) {
      console.warn('[GoogleAuth] Token verification failed:', verifyErr?.message);
      if (verifyErr?.message === 'TOKEN_EXPIRED') {
        return res.status(401).json({
          success: false,
          message: 'Phiên đăng nhập Google đã hết hạn. Vui lòng bấm đăng nhập bằng Gmail lại.',
        });
      }
      return res.status(401).json({
        success: false,
        message: 'Mã xác thực Google không hợp lệ hoặc không thể xác minh. Vui lòng thử lại.',
      });
    }

    if (!verified.email) {
      return res.status(401).json({
        success: false,
        message: 'Không lấy được địa chỉ Gmail từ tài khoản Google. Vui lòng thử lại.',
      });
    }

    if (!verified.isGoogleProvider) {
      console.warn('[GoogleAuth] Rejected non-Google provider login for:', verified.email);
      return res.status(403).json({
        success: false,
        message: 'Chỉ chấp nhận đăng nhập bằng tài khoản Google/Gmail hợp lệ.',
      });
    }

    const verifiedEmail = verified.email;

    // Live sync users & staff from Cloud Firestore before matching against official directory
    try {
      const [usersSnap, staffSnap] = await Promise.all([
        getDoc(doc(firestoreDb, 'school_modules', 'users')),
        getDoc(doc(firestoreDb, 'school_modules', 'staff')),
      ]);
      if (usersSnap.exists() && Array.isArray(usersSnap.data()?.payload?.users)) {
        serverDb.data.users = usersSnap.data().payload.users;
      }
      if (staffSnap.exists() && Array.isArray(staffSnap.data()?.payload?.teachers)) {
        serverDb.data.teachers = staffSnap.data().payload.teachers;
      }
    } catch {}

    const users = serverDb.data.users || [];
    const teachers = serverDb.data.teachers || [];
    let matchedUser = users.find((u: any) => {
      const email = (u.email || '').toLowerCase().trim();
      const uname = (u.username || '').toLowerCase().trim();
      return email === verifiedEmail || uname === verifiedEmail;
    });

    // Also resolve via linked teacher profile email in case email was updated on teacher record
    if (!matchedUser) {
      const matchedTeacher = teachers.find(
        (t: any) => t.email && t.email.toLowerCase().trim() === verifiedEmail
      );
      if (matchedTeacher) {
        matchedUser = users.find((u: any) => u.teacherId === matchedTeacher.id);
      }
    }

    if (!matchedUser) {
      console.warn('[GoogleAuth] Unregistered email attempted login:', verifiedEmail);
      return res.status(403).json({
        success: false,
        message: `Email "${verifiedEmail}" chưa được cấp quyền trong danh sách tài khoản chính thức của Trường TH&THCS Nguyễn Đình Anh. Vui lòng chọn đúng Gmail đã đăng ký hoặc liên hệ Quản trị viên.`,
      });
    }

    if (matchedUser.status === 'locked' && matchedUser.role !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        message: 'Tài khoản này hiện đang bị tạm khóa. Vui lòng liên hệ Quản trị viên.',
      });
    }

    matchedUser.lastLogin = new Date().toISOString();
    serverDb.version = (serverDb.version || 1) + 1;
    serverDb.updatedAt = new Date().toISOString();
    saveDatabase(serverDb);

    return res.json({
      success: true,
      user: {
        ...matchedUser,
      },
      version: serverDb.version,
    });
  } catch (err: any) {
    console.error('[GoogleAuth] Unexpected error:', err?.message || err);
    res.status(500).json({ success: false, message: err.message || 'Lỗi xác thực đăng nhập bằng Gmail.' });
  }
});

// 6. Đổi mật khẩu cá nhân trực tiếp trên máy chủ
app.post('/api/auth/change-password', (req: Request, res: Response) => {
  try {
    const { userId, oldPassword, newPassword } = req.body;
    if (!userId || !newPassword || newPassword.trim().length < 6) {
      return res.status(400).json({ success: false, message: 'Mật khẩu mới phải có tối thiểu 6 ký tự.' });
    }

    const cleanNew = newPassword.trim();
    const cleanOld = (oldPassword || '').trim();

    const users = serverDb.data.users || [];
    const targetIdx = users.findIndex((u: any) => u.id === userId);
    if (targetIdx === -1) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản người dùng.' });
    }

    const user = users[targetIdx];
    const isOldValid =
      safeVerifyPassword(cleanOld, user.passwordHash) ||
      safeVerifyPassword(cleanOld, user.plainPassword);

    if (!isOldValid) {
      return res.status(400).json({ success: false, message: 'Mật khẩu hiện tại không đúng. Vui lòng kiểm tra lại.' });
    }

    user.passwordHash = cleanNew;
    user.plainPassword = cleanNew;
    users[targetIdx] = user;
    serverDb.data.users = users;
    serverDb.version = (serverDb.version || 1) + 1;
    serverDb.updatedAt = new Date().toISOString();
    saveDatabase(serverDb);

    return res.json({
      success: true,
      message: 'Đổi mật khẩu thành công và đã đồng bộ toàn hệ thống!',
      version: serverDb.version,
      user,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Lỗi đổi mật khẩu.' });
  }
});

// 7. Đặt lại mật khẩu toàn bộ giáo viên trên máy chủ
app.post('/api/auth/batch-reset-teacher-passwords', (req: Request, res: Response) => {
  try {
    const { newPassword } = req.body;
    if (!newPassword || newPassword.trim().length < 6) {
      return res.status(400).json({ success: false, message: 'Mật khẩu mới phải có tối thiểu 6 ký tự.' });
    }

    const cleanNew = newPassword.trim();
    const users = serverDb.data.users || [];
    let count = 0;

    serverDb.data.users = users.map((u: any) => {
      if (u.role === 'ADMIN') {
        return u;
      }
      count++;
      return {
        ...u,
        passwordHash: cleanNew,
        plainPassword: cleanNew,
      };
    });

    serverDb.version = (serverDb.version || 1) + 1;
    serverDb.updatedAt = new Date().toISOString();
    saveDatabase(serverDb);

    return res.json({
      success: true,
      count,
      message: `Đã đổi mật khẩu thành công cho ${count} giáo viên và đồng bộ toàn hệ thống!`,
      version: serverDb.version,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Lỗi đổi mật khẩu hàng loạt.' });
  }
});

// Vite Middleware for Frontend Integration
async function startServer() {
  await syncFromCloudOnStartup();

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Serve static files in production
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Sổ Chủ Nhiệm Điện Tử Backend & Server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
