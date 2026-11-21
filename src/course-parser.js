const ignoredNames = new Set(['课程', '课程名称', '课程类别', '课程性质', '培养方案', '课表', '学分', '学时', '学期', '必修', '选修', '必修课', '选修课', '考试', '考查', '备注']);
const coursePattern = /数学|代数|英语|物理|化学|程序|设计|原理|技术|基础|系统|结构|算法|数据库|网络|实验|实训|导论|概论|经济学|管理学|电路|信号|统计|语言|语文|写作|思政|法治|纲要|政策|教育|体育|计算机|软件|人工智能|机器学习|工程|规划|课程|学$|史$/;

function cleanCourseName(value) {
  return value
    .replace(/^\s*(?:\d+|[一二三四五六七八九十]+)[、.．)）]\s*/, '')
    .replace(/^[A-Za-z]{1,8}\d{1,6}\s+/, '')
    .replace(/课程(?:名称)?[:：]/g, '')
    .replace(/(?:必修|选修|考试|考查|必修课|选修课)$/g, '')
    .replace(/[\s]+/g, '')
    .replace(/[，,；;。]$/, '')
    .trim();
}

function isCourseName(value) {
  return value.length >= 2 && value.length <= 30 && /[\u4e00-\u9fff]/.test(value) && !ignoredNames.has(value) && coursePattern.test(value) && !/^(第[一二三四五六七八九十\d]+学期|专业教育|通识教育)$/u.test(value);
}

export function extractCourses(input) {
  const text = String(input || '').trim();
  if (!text) return [];
  const candidates = [];
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

  for (const line of lines) {
    const labeled = line.match(/课程(?:名称)?[:：]\s*([^，,；;]+)/);
    if (labeled) candidates.push(labeled[1]);
    if (/[、，,；;]/.test(line) && !/\d+\s+(?:学分|学时)/.test(line)) {
      line.split(/[、，,；;]/).forEach((part) => candidates.push(part));
      continue;
    }
    const parts = line.split(/\s{1,}|\t/).filter(Boolean);
    if (parts.length > 1) {
      const chineseParts = parts.filter((part) => /[\u4e00-\u9fff]/.test(part));
      if (chineseParts.length) candidates.push(chineseParts[0]);
    } else if (!labeled) {
      candidates.push(line);
    }
  }

  const seen = new Set();
  return candidates.map(cleanCourseName).filter((course) => {
    if (!isCourseName(course) || seen.has(course)) return false;
    seen.add(course);
    return true;
  }).slice(0, 20);
}