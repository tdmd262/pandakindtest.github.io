import { Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun, ImageRun, AlignmentType, VerticalAlign, WidthType, BorderStyle, ShadingType, IRunOptions, Indent, PageBreak, Footer, PageNumber, PageOrientation } from "docx";
import * as XLSX from 'xlsx';
import { Question, MultipleChoiceQuestion, MultipleSelectQuestion, TrueFalseQuestion, FillInBlankQuestion, ReadingComprehensionQuestion, TrueFalseMultiQuestion, MatchingQuestion, Exam, Deck, Card } from '../types';

// Helper to convert base64 data URL to ArrayBuffer
const base64ToBuffer = async (dataUrl: string): Promise<ArrayBuffer> => {
    const response = await fetch(dataUrl);
    const blob = await response.blob();
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as ArrayBuffer);
        reader.onerror = reject;
        reader.readAsArrayBuffer(blob);
    });
};

const createQuestionTable = async (question: Question, index: number): Promise<Table> => {
    const questionNumberText = `Câu ${index + 1}`;
    
    let imageRun: ImageRun | null = null;
    if (question.imageUrl) {
        try {
            const buffer = await base64ToBuffer(question.imageUrl);
            imageRun = new ImageRun({
                data: buffer,
                transformation: {
                    width: 150,
                    height: 150,
                },
            });
        } catch (e) {
            console.error("Could not process image for DOCX:", e);
        }
    }

    const questionContentParagraphs = [
        new Paragraph({ children: [new TextRun(question.questionText)] })
    ];
    if (imageRun) {
        questionContentParagraphs.push(new Paragraph({ children: [imageRun], alignment: AlignmentType.CENTER }));
    }

    const rows: TableRow[] = [];

    // 1. Question Row
    rows.push(new TableRow({
        children: [
            new TableCell({
                children: [new Paragraph({ text: questionNumberText, alignment: AlignmentType.CENTER })],
                shading: { fill: "A8D08D", type: ShadingType.CLEAR, color: "auto" },
                verticalAlign: VerticalAlign.CENTER,
            }),
            new TableCell({
                children: questionContentParagraphs,
                verticalAlign: VerticalAlign.CENTER,
            }),
        ],
    }));

    // 2. Answer Rows & Correct Answer Logic
    let correctAnswerText = 'N/A';
    if (question.type === 'multiple_choice' || question.type === 'multiple_select') {
        const q = question; // Let TS infer type
        q.answers.forEach((ans, i) => {
            rows.push(new TableRow({
                children: [
                    new TableCell({ children: [new Paragraph(`  ${String.fromCharCode(65 + i)})`)] }),
                    new TableCell({ children: [new Paragraph(ans.text)] }),
                ],
            }));
        });
        if (q.type === 'multiple_choice') {
            correctAnswerText = String.fromCharCode(65 + q.correctAnswerIndex);
        } else {
            correctAnswerText = q.correctAnswerIndices.map(i => String.fromCharCode(65 + i)).join(', ');
        }
    }

    // 3. Explanation Row
    rows.push(new TableRow({
        children: [
            new TableCell({ children: [new Paragraph("  Lời giải")] }),
            new TableCell({ children: [new Paragraph(question.explanation || '')] }),
        ],
    }));

    // 4. Correct Answer Row
    rows.push(new TableRow({
        children: [
            new TableCell({ children: [new Paragraph("  Đáp án")] }),
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: correctAnswerText, bold: true })] })] }),
        ],
    }));

    return new Table({
        columnWidths: [1500, 8000], // Adjust widths as needed, e.g., ~15% and 85%
        rows,
        borders: {
            top: { style: BorderStyle.SINGLE, size: 1, color: "000000" },
            bottom: { style: BorderStyle.SINGLE, size: 1, color: "000000" },
            left: { style: BorderStyle.SINGLE, size: 1, color: "000000" },
            right: { style: BorderStyle.SINGLE, size: 1, color: "000000" },
            insideHorizontal: { style: BorderStyle.SINGLE, size: 1, color: "000000" },
            insideVertical: { style: BorderStyle.SINGLE, size: 1, color: "000000" },
        },
    });
};

export const exportQuestionsToDocx = async (questions: Question[]) => {
    // Recreate title from image
    const title = new Paragraph({
        children: [
            new TextRun({ text: "LOẠI CÂU TRẮC NGHIỆM CHUẨN: Loại 8", bold: true, size: 32, color: "FF0000" }),
            new TextRun({ text: "Trả lời câu hỏi bằng cách chọn một trong số 4 phương án", size: 24, color: "0000FF", break: 1 }),
            new TextRun({ text: "(Chọn phương án (A hoặc B, C, D) để trả lời cho mỗi câu hỏi sau đây)", size: 20, color: "00B050", break: 1, italics: true }),
        ],
        alignment: AlignmentType.CENTER,
    });

    const tablesWithSpacers = (await Promise.all(
        questions.map(async (q, i) => {
            const table = await createQuestionTable(q, i);
            // Return an array containing the table and a spacer paragraph to separate questions
            return [table, new Paragraph({ text: "" })];
        })
    )).flat(); // .flat() to convert array of arrays into a single array

    const doc = new Document({
        sections: [{
            children: [
                title,
                new Paragraph({ text: "" }), // Spacer after title
                ...tablesWithSpacers,
            ],
        }],
    });
    
    const blob = await Packer.toBlob(doc);
    
    // Create a link and trigger the download
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "xuat_cau_hoi_chi_tiet.docx";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
};

// --- NEW EXPORT FUNCTIONS ---

const createHeader = (text: string) => new Paragraph({
    children: [new TextRun({ text, bold: true, size: 24, color: "4F46E5" })],
    spacing: { before: 400, after: 100 },
});

const createTemplateTable = (headers: string[], contentRowsData: string[][]): Table => {
    const headerRow = new TableRow({
        children: headers.map(header => new TableCell({
            children: [new Paragraph({ children: [new TextRun({ text: header, bold: true })] })],
            shading: { fill: "D9EAD3", type: ShadingType.CLEAR, color: "auto" },
        })),
        tableHeader: true,
    });

    const contentRows = contentRowsData.map(rowContent => new TableRow({
        children: rowContent.map((cellContent, cellIndex) => new TableCell({
            children: [new Paragraph(cellContent)],
            verticalAlign: VerticalAlign.CENTER,
        })),
    }));

    return new Table({
        rows: [headerRow, ...contentRows],
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: {
            top: { style: BorderStyle.SINGLE, size: 1, color: "000000" },
            bottom: { style: BorderStyle.SINGLE, size: 1, color: "000000" },
            left: { style: BorderStyle.SINGLE, size: 1, color: "000000" },
            right: { style: BorderStyle.SINGLE, size: 1, color: "000000" },
            insideHorizontal: { style: BorderStyle.SINGLE, size: 1, color: "000000" },
            insideVertical: { style: BorderStyle.SINGLE, size: 1, color: "000000" },
        },
    });
};

const createQuestionParagraphsForExam = async (question: Question, index: number, subIndex?: number): Promise<Paragraph[]> => {
    const paragraphs: Paragraph[] = [];
    const questionNumber = subIndex === undefined ? `Câu ${index + 1}: ` : `Câu ${index + 1}.${subIndex + 1}: `;
    
    const textRuns: IRunOptions[] = [new TextRun({ text: questionNumber, bold: true })];
    if (question.questionText) {
        textRuns.push(new TextRun(question.questionText));
    }
    paragraphs.push(new Paragraph({ children: textRuns, spacing: { after: 100 } }));

    if (question.imageUrl) {
        try {
            const buffer = await base64ToBuffer(question.imageUrl);
            const imageRun = new ImageRun({
                data: buffer,
                transformation: { width: 300, height: 300 },
            });
            paragraphs.push(new Paragraph({ children: [imageRun], alignment: AlignmentType.CENTER }));
        } catch (e) {
            console.error("Could not process image for DOCX exam:", e);
            paragraphs.push(new Paragraph({ children: [new TextRun({ text: "[Lỗi tải hình ảnh]", italics: true })] }));
        }
    }

    switch (question.type) {
        case 'multiple_choice':
        case 'multiple_select':
            question.answers.forEach((ans, i) => {
                paragraphs.push(new Paragraph({
                    children: [
                        new TextRun(`${String.fromCharCode(65 + i)}. `),
                        new TextRun(ans.text),
                    ],
                    indent: { left: 400 },
                    alignment: AlignmentType.LEFT,
                }));
            });
            break;
        case 'matching':
            const shuffledAnswers = [...question.answers].sort(() => Math.random() - 0.5);
            paragraphs.push(new Paragraph({ text: "Nối Cột A với Cột B cho phù hợp:", alignment: AlignmentType.LEFT }));
            question.prompts.forEach((p, i) => paragraphs.push(new Paragraph({ text: `  ${i + 1}) ${p}`, indent: { left: 200 }, alignment: AlignmentType.LEFT })));
            shuffledAnswers.forEach((a, i) => paragraphs.push(new Paragraph({ text: `  ${String.fromCharCode(65 + i)}) ${a}`, indent: { left: 200 }, alignment: AlignmentType.LEFT })));
            break;
    }

    if (question.type === 'reading_comprehension') {
        for (let i = 0; i < question.subQuestions.length; i++) {
            const subQ = question.subQuestions[i];
            paragraphs.push(new Paragraph({ text: "" })); // spacer
            const subQParagraphs = await createQuestionParagraphsForExam(subQ as Question, index, i);
            paragraphs.push(...subQParagraphs);
        }
    }
    
    paragraphs.push(new Paragraph({ text: "" })); // Spacer after each question
    return paragraphs;
}

const instructionHeaders: Partial<Record<Question['type'], string>> = {
    multiple_choice: "I. PHẦN TRẮC NGHIỆM - Khoanh tròn vào phương án trả lời đúng nhất cho mỗi câu hỏi dưới đây:",
    multiple_select: "II. PHẦN TRẮC NGHIỆM NHIỀU ĐÁP ÁN - Chọn tất cả các phương án đúng cho mỗi câu hỏi dưới đây:",
    true_false: "III. PHẦN ĐÚNG/SAI - Xác định các mệnh đề sau là Đúng hay Sai:",
    true_false_multi: "IV. PHẦN ĐÚNG/SAI (NHIỀU MỆNH ĐỀ) - Xác định mỗi mệnh đề trong câu hỏi sau là Đúng hay Sai:",
    matching: "V. PHẦN NỐI CỘT - Nối các mục ở Cột A với các mục tương ứng ở Cột B:",
    fill_in_blank: "VI. PHẦN ĐIỀN KHUYẾT - Điền vào chỗ trống để hoàn thành các câu sau:",
    reading_comprehension: "VII. PHẦN ĐỌC HIỂU - Đọc kỹ đoạn văn sau và trả lời các câu hỏi bên dưới:",
};

// FIX: Added missing generateQuestionTemplateDocx function to allow users to download a DOCX template for bulk question import via AI.
export const generateQuestionTemplateDocx = async () => {
    const docChildren: (Paragraph | Table)[] = [];

    // MC example
    const mcHeaders = ["Nội dung câu hỏi", "Đáp án A", "Đáp án B", "Đáp án C", "Đáp án D", "Đáp án đúng (A/B/C/D)", "Lời giải", "Mức độ", "Điểm"];
    const mcRows = [
        [
            "Trái Đất là hành tinh thứ mấy trong Hệ Mặt Trời?",
            "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm",
            "B",
            "Trái Đất là hành tinh thứ ba tính từ Mặt Trời.", "Nhận biết", "1"
        ],
        [ "", "", "", "", "", "", "", "", "" ]
    ];
    docChildren.push(createHeader("[TYPE: MC] Trắc nghiệm (Một đáp án đúng)"));
    docChildren.push(createTemplateTable(mcHeaders, mcRows));
    docChildren.push(new Paragraph(""));

    // MS example
    const msHeaders = ["Nội dung câu hỏi", "Đáp án A", "Đáp án B", "Đáp án C", "Đáp án D", "Đáp án đúng (VD: A,C)", "Lời giải", "Mức độ", "Điểm"];
    const msRows = [
        [
            "Chọn các thành phố là thủ đô quốc gia.",
            "Hà Nội", "New York", "Paris", "TP. Hồ Chí Minh",
            "A,C",
            "Hà Nội là thủ đô Việt Nam, Paris là thủ đô Pháp.", "Thông hiểu", "1"
        ],
        [ "", "", "", "", "", "", "", "", "" ]
    ];
    docChildren.push(createHeader("[TYPE: MS] Trắc nghiệm (Nhiều đáp án đúng)"));
    docChildren.push(createTemplateTable(msHeaders, msRows));
    docChildren.push(new Paragraph(""));
    
    // TF example
    const tfHeaders = ["Nội dung câu hỏi", "Đáp án đúng (Đúng/Sai)", "Lời giải", "Mức độ", "Điểm"];
    const tfRows = [
        [
            "Nước sôi ở 100 độ C trong điều kiện áp suất tiêu chuẩn.",
            "Đúng",
            "Ở áp suất 1 atm, nước sôi ở 100°C.", "Nhận biết", "0.5"
        ],
        [ "", "", "", "", "" ]
    ];
    docChildren.push(createHeader("[TYPE: TF] Đúng/Sai"));
    docChildren.push(createTemplateTable(tfHeaders, tfRows));
    docChildren.push(new Paragraph(""));

    // FIB example
    const fibHeaders = ["Nội dung câu hỏi", "Đáp án đúng (phân cách bởi ';')", "Lời giải", "Mức độ", "Điểm"];
    const fibRows = [
        [
            "Paris là thủ đô của nước [____].",
            "Pháp; France",
            "Paris là thủ đô của Cộng hòa Pháp.", "Nhận biết", "1"
        ],
        [ "", "", "", "", "" ]
    ];
    docChildren.push(createHeader("[TYPE: FIB] Điền vào chỗ trống"));
    docChildren.push(createTemplateTable(fibHeaders, fibRows));
    docChildren.push(new Paragraph(""));


    const doc = new Document({
        sections: [{
            children: [
                new Paragraph({ text: "QuizMaster - Mẫu Nhập Câu Hỏi", bold: true, alignment: AlignmentType.CENTER, spacing: { after: 200 } }),
                new Paragraph({ text: "LƯU Ý: Sau khi điền, vui lòng lưu tệp dưới dạng PDF trước khi tải lên ứng dụng.", italics: true, alignment: AlignmentType.CENTER, spacing: { after: 400 } }),
                ...docChildren
            ],
        }],
    });

    const blob = await Packer.toBlob(doc);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "mau_nhap_cau_hoi.docx";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
};

export const exportQuestionsAsExamDocx = async (questions: Question[], exam: Exam) => {
    // --- Start: Define Reusable Header Components ---
    const defaultFont = "Times New Roman";
    const defaultSize = 28; // 14pt
    const boldCapsRun = (text: string, underline = false) => new TextRun({ text: text.toUpperCase(), bold: true, font: defaultFont, size: defaultSize, underline: underline ? {} : undefined });
    const boldRun = (text: string) => new TextRun({ text, bold: true, font: defaultFont, size: defaultSize });
    
    const date = new Date().toLocaleDateString('vi-VN');
    const redBorder = { style: BorderStyle.SINGLE, size: 4, color: "FF0000" };
    const examCode = String(Math.floor(100 + Math.random() * 900));

    const headerTable = new Table({
        columnWidths: [4500, 4500],
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: { top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE }, left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE }, insideHorizontal: { style: BorderStyle.NONE }, insideVertical: { style: BorderStyle.NONE } },
        rows: [
            new TableRow({
                children: [
                    // Left Cell
                    new TableCell({
                        children: [
                            new Paragraph({ children: [boldCapsRun("QUIZMASTER")] }),
                            new Paragraph({ children: [boldCapsRun("PANDAKID", true)] }),
                            new Paragraph({ text: "" }),
                            new Table({
                                rows: [ new TableRow({ children: [ new TableCell({
                                    children: [new Paragraph({ children: [boldCapsRun("ĐỀ CHÍNH THỨC")], alignment: AlignmentType.CENTER })],
                                    borders: { top: redBorder, bottom: redBorder, left: redBorder, right: redBorder },
                                }) ] }) ],
                                width: { size: 2500, type: WidthType.DXA },
                            })
                        ],
                        verticalAlign: VerticalAlign.TOP,
                    }),
                    // Right Cell
                    new TableCell({
                        children: [
                            new Paragraph({ children: [boldCapsRun("ĐỀ KIỂM TRA TRẮC NGHIỆM")], alignment: AlignmentType.CENTER }),
                            new Paragraph({ children: [boldRun(`Môn thi: ${exam.name}`)], alignment: AlignmentType.CENTER }),
                            new Paragraph({ children: [boldRun(`Ngày kiểm tra: ${date}`)], alignment: AlignmentType.CENTER }),
                            new Paragraph({ children: [boldRun(`Thời gian: ${exam.timeLimitMinutes} phút`)], alignment: AlignmentType.CENTER }),
                            new Paragraph({
                                children: [
                                    boldRun("Đề thi gồm: "),
                                    new TextRun({ children: [PageNumber.TOTAL_PAGES], bold: true, font: defaultFont, size: defaultSize }),
                                    boldRun(" trang")
                                ],
                                alignment: AlignmentType.CENTER,
                            }),
                            new Table({
                                rows: [ new TableRow({ children: [ new TableCell({
                                    children: [new Paragraph({ children: [boldRun(`Mã đề thi: ${examCode}`)], alignment: AlignmentType.CENTER })],
                                    borders: { top: redBorder, bottom: redBorder, left: redBorder, right: redBorder },
                                }) ] }) ],
                                alignment: AlignmentType.CENTER,
                                width: { size: 2500, type: WidthType.DXA }
                            })
                        ],
                        verticalAlign: VerticalAlign.TOP,
                    })
                ]
            })
        ]
    });

    const separator = new Paragraph({
        children: [new TextRun("-----------------------------------------------------------------")],
        alignment: AlignmentType.CENTER,
        spacing: { after: 200 }
    });

    const studentNamePara = new Paragraph({ text: "Họ và tên học sinh: ....................................................................." });
    const studentClassPara = new Paragraph({ text: "Lớp: ............................................................................................." });
    
    const sbdCells = [ new TableCell({ children: [new Paragraph("Số báo danh:")], borders: { top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE }, left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE } }, verticalAlign: VerticalAlign.CENTER, }) ];
    for (let i = 0; i < 6; i++) {
        sbdCells.push(new TableCell({ children: [new Paragraph(" ")], width: { size: 400, type: WidthType.DXA }, borders: { top: { style: BorderStyle.SINGLE }, bottom: { style: BorderStyle.SINGLE }, left: { style: BorderStyle.SINGLE }, right: { style: BorderStyle.SINGLE } } }));
    }
    const sbdTable = new Table({
        rows: [new TableRow({ children: sbdCells })],
        width: { size: 4000, type: WidthType.DXA },
        borders: { top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE }, left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE } },
    });

    const extraInstructionPara = new Paragraph({
        children: [new TextRun({ text: "(Không kể thời gian giao đề)", italics: true })],
        alignment: AlignmentType.CENTER
    });
    const finalSeparator = new Paragraph({
        children: [new TextRun("---")],
        alignment: AlignmentType.CENTER,
        spacing: { before: 100, after: 300 }
    });
    // --- End: Define Reusable Header Components ---


    const docChildren: (Paragraph | Table)[] = [];

    // Add Exam Header
    docChildren.push(headerTable, separator, studentNamePara, studentClassPara, sbdTable, extraInstructionPara, finalSeparator);
    
    // Group questions by type
    const groupedQuestions = questions.reduce((acc, q) => {
        if (!acc[q.type]) { acc[q.type] = []; }
        acc[q.type].push(q);
        return acc;
    }, {} as Record<Question['type'], Question[]>);

    const sectionOrder: Question['type'][] = [ 'reading_comprehension', 'multiple_choice', 'multiple_select', 'true_false', 'true_false_multi', 'matching', 'fill_in_blank', ];
    
    let globalQuestionIndex = 0;

    // Iterate through ordered sections and render questions
    for (const type of sectionOrder) {
        const questionsOfType = groupedQuestions[type];
        if (questionsOfType && questionsOfType.length > 0) {
            const headerText = instructionHeaders[type];
            if (headerText) {
                docChildren.push(new Paragraph({
                    children: [new TextRun({ text: headerText, bold: true, size: 28 })],
                    spacing: { before: 200, after: 100 },
                    alignment: AlignmentType.LEFT,
                }));
            }
            for (const q of questionsOfType) {
                const questionParagraphs = await createQuestionParagraphsForExam(q, globalQuestionIndex);
                docChildren.push(...questionParagraphs);
                globalQuestionIndex++;
            }
        }
    }
    
    docChildren.push(new Paragraph({ text: "----------- HẾT -----------", alignment: AlignmentType.CENTER }));
    
    const endOfExamSignatureBlock = new Table({
        columnWidths: [4500, 4500],
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: { top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE }, left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE }, insideHorizontal: { style: BorderStyle.NONE }, insideVertical: { style: BorderStyle.NONE } },
        rows: [
            new TableRow({
                children: [ new TableCell({ children: [new Paragraph("Họ tên thí sinh: .....................................")] }), new TableCell({ children: [new Paragraph("SBD: .....................................")] }) ]
            }),
            new TableRow({
                children: [ new TableCell({ children: [new Paragraph("Giám thị 1: ...........................................")] }), new TableCell({ children: [new Paragraph("Kí tên: .....................................")] }) ]
            }),
            new TableRow({
                children: [ new TableCell({ children: [new Paragraph("Giám thị 2: ...........................................")] }), new TableCell({ children: [new Paragraph("Kí tên: .....................................")] }) ]
            })
        ]
    });
    docChildren.push(new Paragraph({ text: "" }), endOfExamSignatureBlock);


    docChildren.push(new Paragraph({ children: [new PageBreak()] }));

    // --- START ANSWER SHEET ---
    const answerSheetChildren: (Paragraph | Table)[] = [];
    answerSheetChildren.push(new Paragraph({
        children: [new TextRun({ text: "PHIẾU TRẢ LỜI", bold: true, size: 32 })],
        alignment: AlignmentType.CENTER,
        spacing: { after: 200 }
    }));
    // Add header to answer sheet
    answerSheetChildren.push(headerTable, separator, studentNamePara, studentClassPara, sbdTable, extraInstructionPara, finalSeparator);

    let answerSheetQuestionIndex = 0;
    for (const type of sectionOrder) {
        const questionsOfType = groupedQuestions[type];
        if (questionsOfType && questionsOfType.length > 0) {
            
            const headerText = instructionHeaders[type];
            if (headerText) {
                 answerSheetChildren.push(new Paragraph({
                    children: [new TextRun({ text: headerText.split(" - ")[0], bold: true, size: 28 })],
                    spacing: { before: 200, after: 100 },
                    alignment: AlignmentType.LEFT,
                }));
            }

            for (const q of questionsOfType) {
                const createAnswerEntry = (index: number, subIndex?: number, subQ?: any): Paragraph | Paragraph[] | null => {
                    const questionNumberText = subIndex === undefined ? `Câu ${index + 1}:` : `  ${subIndex + 1}.`;
                    const targetQuestion = subQ || q;
                    const baseParagraphOptions = { indent: { left: subIndex !== undefined ? 800 : 0 }, spacing: { after: 50 }, alignment: AlignmentType.LEFT, };
                    switch (targetQuestion.type) {
                        case 'multiple_choice': case 'multiple_select':
                            return new Paragraph({ ...baseParagraphOptions, children: [ new TextRun({ text: questionNumberText, bold: subIndex === undefined }), new TextRun("\tA\tB\tC\tD") ], });
                        case 'true_false':
                            return new Paragraph({ ...baseParagraphOptions, children: [ new TextRun({ text: questionNumberText, bold: subIndex === undefined }), new TextRun("\tĐúng\tSai") ], });
                        case 'true_false_multi':
                            const tfmParagraphs: Paragraph[] = [new Paragraph({ children: [new TextRun({ text: `Câu ${index + 1}:`, bold: true })], spacing: { after: 50 }, alignment: AlignmentType.LEFT })];
                            (targetQuestion as TrueFalseMultiQuestion).statements.forEach((_, i) => {
                                tfmParagraphs.push(new Paragraph({ children: [ new TextRun(`  ${i + 1}.`), new TextRun("\tĐúng\tSai") ], indent: { left: 400 }, spacing: { after: 50 }, alignment: AlignmentType.LEFT, }));
                            });
                            return tfmParagraphs;
                        case 'fill_in_blank':
                            const numBlanks = (targetQuestion.questionText.match(/\[____\]/g) || []).length || 1;
                            const fibParagraphs: Paragraph[] = [new Paragraph({ children: [new TextRun({ text: questionNumberText, bold: subIndex === undefined })], ...baseParagraphOptions })];
                            for(let i = 0; i < numBlanks; i++) {
                                 fibParagraphs.push(new Paragraph({ text: `  ${numBlanks > 1 ? `${i+1}. ` : ''}................................................................................`, indent: { left: subIndex !== undefined ? 1200 : 400 }, spacing: { after: 50 }, alignment: AlignmentType.LEFT, }));
                            }
                            return fibParagraphs;
                        case 'matching':
                             const matchParagraphs: Paragraph[] = [new Paragraph({ children: [new TextRun({ text: `Câu ${index + 1}:`, bold: true })], spacing: { after: 50 }, alignment: AlignmentType.LEFT })];
                             (targetQuestion as MatchingQuestion).prompts.forEach((_, i) => {
                                 matchParagraphs.push(new Paragraph({ text: `  ${i + 1}. -> _____`, indent: { left: 400 }, spacing: { after: 50 }, alignment: AlignmentType.LEFT, }));
                             });
                             return matchParagraphs;
                        case 'reading_comprehension':
                            const rcParagraphs: Paragraph[] = [new Paragraph({ children: [new TextRun({ text: `Câu ${index + 1}:`, bold: true })], spacing: { after: 50 }, alignment: AlignmentType.LEFT })];
                            (targetQuestion as ReadingComprehensionQuestion).subQuestions.forEach((subQ, i) => {
                                 const subQEntry = createAnswerEntry(index, i, subQ);
                                 if (Array.isArray(subQEntry)) { rcParagraphs.push(...subQEntry); } else if (subQEntry) { rcParagraphs.push(subQEntry); }
                            });
                            return rcParagraphs;
                        default: return null;
                    }
                };
                
                const answerEntry = createAnswerEntry(answerSheetQuestionIndex);
                if(Array.isArray(answerEntry)) { answerSheetChildren.push(...answerEntry); } else if (answerEntry) { answerSheetChildren.push(answerEntry); }
                answerSheetQuestionIndex++;
            }
        }
    }
    answerSheetChildren.push(new Paragraph(""));
    docChildren.push(...answerSheetChildren);
    // --- END ANSWER SHEET ---

    // --- START ANSWER KEY ---
    docChildren.push(new Paragraph({ children: [new PageBreak()] }));
    const answerKeyChildren: Paragraph[] = [];
    answerKeyChildren.push(new Paragraph({ children: [new TextRun({ text: "ĐÁP ÁN CHI TIẾT", bold: true, size: 32 })], alignment: AlignmentType.CENTER, spacing: { after: 400 }, }));
    let answerKeyQuestionIndex = 0;
    for (const type of sectionOrder) {
        const questionsOfType = groupedQuestions[type];
        if (questionsOfType && questionsOfType.length > 0) {
            for (const q of questionsOfType) {
                const createAnswerKeyEntry = (question: Question, index: number, subIndex?: number): (Paragraph | null) | Paragraph[] => {
                    const questionNumberText = subIndex === undefined ? `Câu ${index + 1}:` : `  ${index + 1}.${subIndex + 1}:`;
                    let answerText = "";
                    const targetQuestion = question;
                    const baseParagraphOptions = { indent: { left: subIndex !== undefined ? 800 : 0 }, spacing: { after: 100 }, alignment: AlignmentType.LEFT, };
                    switch (targetQuestion.type) {
                        case 'multiple_choice': answerText = String.fromCharCode(65 + (targetQuestion as MultipleChoiceQuestion).correctAnswerIndex); break;
                        case 'multiple_select': answerText = (targetQuestion as MultipleSelectQuestion).correctAnswerIndices.map(i => String.fromCharCode(65 + i)).join(', '); break;
                        case 'true_false': answerText = (targetQuestion as TrueFalseQuestion).correctAnswer ? 'Đúng' : 'Sai'; break;
                        case 'true_false_multi':
                            const tfmParagraphs: Paragraph[] = [new Paragraph({ children: [new TextRun({ text: `Câu ${index + 1}:`, bold: true })], alignment: AlignmentType.LEFT })];
                            (targetQuestion as TrueFalseMultiQuestion).correctAnswers.forEach((ans, i) => { tfmParagraphs.push(new Paragraph({ text: `  ${i + 1}. ${ans ? 'Đúng' : 'Sai'}`, indent: { left: 400 }, alignment: AlignmentType.LEFT, })); });
                            return tfmParagraphs;
                        case 'fill_in_blank': answerText = (targetQuestion as FillInBlankQuestion).correctAnswers.map(ansArr => ansArr.join(' / ')).join('; '); break;
                        case 'matching':
                             const matchParagraphs: Paragraph[] = [new Paragraph({ children: [new TextRun({ text: `Câu ${index + 1}:`, bold: true })], alignment: AlignmentType.LEFT })];
                             (targetQuestion as MatchingQuestion).correctPairs.forEach((pair, i) => { matchParagraphs.push(new Paragraph({ text: `  ${(question as MatchingQuestion).prompts.indexOf(pair.prompt) + 1}. ${pair.prompt} -> ${pair.answer}`, indent: { left: 400 }, alignment: AlignmentType.LEFT, })); });
                             return matchParagraphs;
                        case 'reading_comprehension':
                            const rcParagraphs: Paragraph[] = [new Paragraph({ children: [new TextRun({ text: `Câu ${index + 1}:`, bold: true })], alignment: AlignmentType.LEFT })];
                            (targetQuestion as ReadingComprehensionQuestion).subQuestions.forEach((subQ, i) => {
                                const subQEntry = createAnswerKeyEntry(subQ as Question, index, i);
                                 if (Array.isArray(subQEntry)) { rcParagraphs.push(...subQEntry); } else if (subQEntry) { rcParagraphs.push(subQEntry); }
                            });
                            return rcParagraphs;
                        default: return null;
                    }
                    return new Paragraph({ ...baseParagraphOptions, children: [ new TextRun({ text: `${questionNumberText} `, bold: subIndex === undefined }), new TextRun({ text: answerText, bold: true, color: "FF0000" }) ], });
                };
                
                const answerKeyEntry = createAnswerKeyEntry(q, answerKeyQuestionIndex);
                if(Array.isArray(answerKeyEntry)) { answerKeyChildren.push(...answerKeyEntry, new Paragraph("")); } else if (answerKeyEntry) { answerKeyChildren.push(answerKeyEntry); }
                answerKeyQuestionIndex++;
            }
        }
    }
    
    docChildren.push(...answerKeyChildren);
    // --- END ANSWER KEY ---

    const doc = new Document({
        styles: {
            default: {
                document: { run: { font: defaultFont, size: defaultSize }, },
                paragraph: { spacing: { after: 120, line: 360 }, alignment: AlignmentType.JUSTIFIED, },
            },
        },
        sections: [{
            footers: {
                default: new Footer({
                    children: [
                        new Paragraph({
                            alignment: AlignmentType.RIGHT,
                            children: [
                                new TextRun(`Mã đề: ${examCode} / trang `),
                                new TextRun({ children: [PageNumber.CURRENT] }),
                            ],
                        }),
                    ],
                }),
            },
            properties: {
                page: { margin: { top: 1276, right: 992, bottom: 1276, left: 1843, }, },
            },
            children: docChildren,
        }],
    });

    const blob = await Packer.toBlob(doc);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "de_thi_kem_dap_an.docx";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
};


export const exportQuestionsForImportDocx = async (questions: Question[]) => {
    const supportedTypes: Question['type'][] = ['multiple_choice', 'multiple_select', 'true_false', 'fill_in_blank'];
    const docChildren: (Paragraph | Table)[] = [];

    const groupedQuestions = questions
        .filter(q => supportedTypes.includes(q.type))
        .reduce((acc, q) => {
            if (!acc[q.type]) {
                acc[q.type] = [];
            }
            acc[q.type].push(q);
            return acc;
        }, {} as Record<string, Question[]>);

    // MC
    if (groupedQuestions.multiple_choice?.length) {
        const headers = ["Nội dung câu hỏi", "Đáp án A", "Đáp án B", "Đáp án C", "Đáp án D", "Đáp án đúng (A/B/C/D)", "Lời giải", "Mức độ", "Điểm"];
        const rows = (groupedQuestions.multiple_choice as MultipleChoiceQuestion[]).map(q => {
            const answers = [...q.answers];
            while (answers.length < 4) answers.push({ text: "" }); // Pad to 4 answers
            return [
                q.questionText,
                answers[0].text, answers[1].text, answers[2].text, answers[3].text,
                String.fromCharCode(65 + q.correctAnswerIndex),
                q.explanation, q.difficulty, String(q.points)
            ];
        });
        docChildren.push(createHeader("[TYPE: MC] Trắc nghiệm (Một đáp án đúng)"));
        docChildren.push(createTemplateTable(headers, rows));
        docChildren.push(new Paragraph(""));
    }

    // MS
    if (groupedQuestions.multiple_select?.length) {
        const headers = ["Nội dung câu hỏi", "Đáp án A", "Đáp án B", "Đáp án C", "Đáp án D", "Đáp án đúng (VD: A,C)", "Lời giải", "Mức độ", "Điểm"];
        const rows = (groupedQuestions.multiple_select as MultipleSelectQuestion[]).map(q => {
            const answers = [...q.answers];
            while (answers.length < 4) answers.push({ text: "" });
            return [
                q.questionText,
                answers[0].text, answers[1].text, answers[2].text, answers[3].text,
                q.correctAnswerIndices.map(i => String.fromCharCode(65 + i)).join(','),
                q.explanation, q.difficulty, String(q.points)
            ];
        });
        docChildren.push(createHeader("[TYPE: MS] Trắc nghiệm (Nhiều đáp án đúng)"));
        docChildren.push(createTemplateTable(headers, rows));
        docChildren.push(new Paragraph(""));
    }
    
    // TF
    if (groupedQuestions.true_false?.length) {
        const headers = ["Nội dung câu hỏi", "Đáp án đúng (Đúng/Sai)", "Lời giải", "Mức độ", "Điểm"];
        const rows = (groupedQuestions.true_false as TrueFalseQuestion[]).map(q => [
            q.questionText,
            q.correctAnswer ? "Đúng" : "Sai",
            q.explanation, q.difficulty, String(q.points)
        ]);
        docChildren.push(createHeader("[TYPE: TF] Đúng/Sai"));
        docChildren.push(createTemplateTable(headers, rows));
        docChildren.push(new Paragraph(""));
    }

    // FIB
    if (groupedQuestions.fill_in_blank?.length) {
        const headers = ["Nội dung câu hỏi", "Đáp án đúng (phân cách bởi ';')", "Lời giải", "Mức độ", "Điểm"];
        const rows = (groupedQuestions.fill_in_blank as FillInBlankQuestion[]).map(q => [
            q.questionText,
            (q.correctAnswers[0] || []).join('; '),
            q.explanation, q.difficulty, String(q.points)
        ]);
        docChildren.push(createHeader("[TYPE: FIB] Điền vào chỗ trống"));
        docChildren.push(createTemplateTable(headers, rows));
        docChildren.push(new Paragraph(""));
    }


    const doc = new Document({
        sections: [{
            children: [
                new Paragraph({ text: "File xuất cho QuizMaster", bold: true, alignment: AlignmentType.CENTER, spacing: { after: 200 } }),
                ...docChildren
            ],
        }],
    });

    const blob = await Packer.toBlob(doc);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "xuat_cau_hoi_quizmaster.docx";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}


// --- ANKI DOCX FUNCTIONS ---

export const generateAnkiTemplateDocx = async () => {
    const doc = new Document({
        styles: {
            default: {
                document: {
                    run: { font: "Times New Roman", size: 28 }, // 14pt
                },
            },
            paragraphStyles: [
                {
                    id: "Heading1",
                    name: "Heading 1",
                    basedOn: "Normal",
                    next: "Normal",
                    run: { size: 32, bold: true, color: "818CF8" },
                    paragraph: { spacing: { before: 240, after: 120 } },
                },
            ],
        },
        sections: [{
            properties: {
                page: {
                    size: {
                        orientation: PageOrientation.LANDSCAPE,
                    },
                },
            },
            children: [
                new Paragraph({
                    children: [new TextRun({ text: "QuizMaster Anki", bold: true, size: 48, color: "4F46E5" })],
                    alignment: AlignmentType.CENTER,
                }),
                new Paragraph({
                    children: [new TextRun({ text: "Mẫu Nhập Dữ Liệu Hàng Loạt", bold: true, size: 36 })],
                    alignment: AlignmentType.CENTER,
                    spacing: { after: 400 },
                }),

                new Paragraph({ text: "HƯỚNG DẪN CHUNG", style: "Heading1" }),
                new Paragraph({ text: "1. Điền dữ liệu vào các bảng 'Bộ thẻ' và 'Thẻ' bên dưới. Xóa các dòng ví dụ và điền dữ liệu của bạn vào các hàng trống.", bullet: { level: 0 } }),
                new Paragraph({ text: "2. Sau khi điền xong, lưu file và vào ứng dụng QuizMaster, mục Anki, chọn 'Nhập từ File' và tải file này lên.", bullet: { level: 0 } }),
                new Paragraph({ text: "3. AI sẽ tự động đọc và tạo các bộ thẻ và thẻ tương ứng.", bullet: { level: 0 } }),
                new Paragraph({ text: "LƯU Ý QUAN TRỌNG VỀ MEDIA (HÌNH ẢNH/ÂM THANH):", bold: true, spacing: { before: 200 } }),
                new Paragraph({ text: "   • Do giới hạn kỹ thuật, việc nhập hình ảnh và âm thanh trực tiếp từ file Word chưa được hỗ trợ. Vui lòng thêm media bằng cách chỉnh sửa từng thẻ trong ứng dụng sau khi đã nhập dữ liệu văn bản.", bullet: { level: 1 } }),
                
                new Paragraph({ text: "BẢNG BỘ THẺ", style: "Heading1", spacing: { before: 400 } }),
                new Paragraph("Sử dụng dấu '::' để tạo bộ thẻ con. Ví dụ: 'Y Khoa::Sinh Lý::Tuần hoàn' sẽ tạo bộ thẻ 'Tuần hoàn' nằm trong 'Sinh Lý', và 'Sinh Lý' nằm trong 'Y Khoa'."),
                createTemplateTable(
                    ["Tên bộ thẻ", "Mô tả"],
                    [
                        ["Y Khoa", "Các môn học thuộc khối ngành Y Khoa"],
                        ["Y Khoa::Sinh Lý", "Mô tả về môn Sinh lý học."],
                        ["Ngoại Ngữ", "Học các ngôn ngữ mới."],
                        ["Ngoại Ngữ::Tiếng Anh", "Từ vựng và ngữ pháp tiếng Anh."],
                    ]
                ),

                new Paragraph({ text: "BẢNG THẺ", style: "Heading1", spacing: { before: 400 } }),
                new Paragraph("Điền thông tin thẻ tương ứng vào các cột. Chỉ điền các cột cần thiết cho loại thẻ của bạn."),
                createTemplateTable(
                    ["Tên bộ thẻ", "Loại thẻ", "Mặt trước", "Mặt sau", "Từ vựng", "Định nghĩa", "Khuyết chữ", "Phiên âm", "Ví dụ", "Đồng nghĩa/Trái nghĩa", "Hình ảnh", "Nhãn"],
                    [
                        ["Y Khoa::Sinh Lý", "basic", "Máu gồm mấy thành phần chính?", "2 thành phần: huyết tương và các tế bào máu.", "", "", "", "", "", "", "Để trống", "sinh-ly,mau"],
                        ["Ngoại Ngữ::Tiếng Anh", "vocabulary", "", "", "Demise", "Cái chết; sự kết thúc của một cái gì đó quyền lực.", "de__se", "/dɪˈmaɪz/", "The demise of the company was sudden.", "death, passing", "Để trống", "ielts,band8"],
                    ]
                )
            ],
        }],
    });

    const blob = await Packer.toBlob(doc);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "mau_nhap_anki.docx";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
};

export const exportAnkiDataToDocx = async (decks: Deck[], cards: Card[]) => {
    const deckRows = decks.map(d => [d.name, d.description || '']);
    const cardRows = cards.map(c => [
        decks.find(d => d.id === c.deckId)?.name || '',
        c.cardType,
        c.front,
        c.back,
        c.vocabularyWord || '',
        c.definition || '',
        c.cloze || '',
        c.phonetic || '',
        c.example || '',
        c.synonymsAntonyms || '',
        c.imageUrl ? '[DỮ LIỆU HÌNH ẢNH]' : '',
        c.tags?.join(', ') || ''
    ]);

    const doc = new Document({
        styles: {
            default: {
                document: {
                    run: { font: "Times New Roman", size: 28 }, // 14pt
                },
            },
            paragraphStyles: [
                {
                    id: "Heading1",
                    name: "Heading 1",
                    basedOn: "Normal",
                    next: "Normal",
                    run: { size: 32, bold: true, color: "818CF8" },
                    paragraph: { spacing: { before: 240, after: 120 } },
                },
            ],
        },
        sections: [{
            properties: {
                page: {
                    size: {
                        orientation: PageOrientation.LANDSCAPE,
                    },
                },
            },
            children: [
                new Paragraph({
                    children: [new TextRun({ text: "QuizMaster Anki - Dữ liệu Sao lưu", bold: true, size: 36 })],
                    alignment: AlignmentType.CENTER,
                    spacing: { after: 400 },
                }),
                new Paragraph({ text: `Sao lưu ngày: ${new Date().toLocaleString('vi-VN')}` }),

                new Paragraph({ text: "BỘ THẺ", style: "Heading1" }),
                createTemplateTable(["Tên bộ thẻ", "Mô tả"], deckRows),
                
                new Paragraph({ text: "THẺ", style: "Heading1" }),
                createTemplateTable(
                     ["Tên bộ thẻ", "Loại thẻ", "Mặt trước", "Mặt sau", "Từ vựng", "Định nghĩa", "Khuyết chữ", "Phiên âm", "Ví dụ", "Đồng nghĩa/Trái nghĩa", "Hình ảnh", "Nhãn"],
                     cardRows
                ),
            ],
        }],
    });

    const blob = await Packer.toBlob(doc);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `anki_backup_${new Date().toISOString().slice(0, 10)}.docx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
};


// --- ANKI XLSX FUNCTIONS ---

export const generateAnkiTemplateXlsx = async () => {
    const wb = XLSX.utils.book_new();

    // Instructions Sheet
    const instructions = [
        ["QuizMaster Anki - Mẫu Nhập Dữ Liệu Excel"],
        [],
        ["HƯỚNG DẪN CHUNG"],
        ["1. Điền dữ liệu vào các trang tính (sheet) 'Bộ thẻ' và 'Thẻ'."],
        ["2. Sử dụng dấu '::' trong cột 'Tên bộ thẻ' để tạo bộ thẻ con. Ví dụ: 'Y Khoa::Sinh Lý'."],
        ["3. Sau khi điền xong, lưu file và vào ứng dụng, chọn 'Nhập từ File' và tải lên file Excel này."],
        ["LƯU Ý VỀ MEDIA: Việc nhập hình ảnh/âm thanh từ Excel chưa được hỗ trợ. Vui lòng thêm media bằng cách chỉnh sửa thẻ trong ứng dụng sau khi nhập."]
    ];
    const wsInstructions = XLSX.utils.aoa_to_sheet(instructions);
    XLSX.utils.book_append_sheet(wb, wsInstructions, "Hướng dẫn");

    // Decks Sheet
    const decksData = [
        ["Tên bộ thẻ", "Mô tả"],
        ["Y Khoa", "Các môn học thuộc khối ngành Y Khoa"],
        ["Y Khoa::Sinh Lý", "Mô tả về môn Sinh lý học."],
        ["Ngoại Ngữ::Tiếng Anh", "Từ vựng và ngữ pháp tiếng Anh."],
    ];
    const wsDecks = XLSX.utils.aoa_to_sheet(decksData);
    XLSX.utils.book_append_sheet(wb, wsDecks, "Bộ thẻ");

    // Cards Sheet
    const cardsData = [
        ["Tên bộ thẻ", "Loại thẻ", "Mặt trước", "Mặt sau", "Từ vựng", "Định nghĩa", "Khuyết chữ", "Phiên âm", "Ví dụ", "Đồng nghĩa/Trái nghĩa", "Nhãn"],
        ["Y Khoa::Sinh Lý", "basic", "Máu gồm mấy thành phần chính?", "2 thành phần: huyết tương và các tế bào máu.", "", "", "", "", "", "", "sinh-ly,mau"],
        ["Ngoại Ngữ::Tiếng Anh", "vocabulary", "", "", "Demise", "Cái chết; sự kết thúc của một cái gì đó quyền lực.", "de__se", "/dɪˈmaɪz/", "The demise of the company was sudden.", "death, passing", "ielts,band8"],
    ];
    const wsCards = XLSX.utils.aoa_to_sheet(cardsData);
    XLSX.utils.book_append_sheet(wb, wsCards, "Thẻ");
    
    XLSX.writeFile(wb, "mau_nhap_anki.xlsx");
};

export const exportAnkiDataToXlsx = async (decks: Deck[], cards: Card[]) => {
    const wb = XLSX.utils.book_new();

    // Decks Sheet
    const decksData = [["Tên bộ thẻ", "Mô tả"]].concat(
        decks.map(d => [d.name, d.description || ''])
    );
    const wsDecks = XLSX.utils.aoa_to_sheet(decksData);
    XLSX.utils.book_append_sheet(wb, wsDecks, "Bộ thẻ");

    // Cards Sheet
    const cardHeaders = ["Tên bộ thẻ", "Loại thẻ", "Mặt trước", "Mặt sau", "Từ vựng", "Định nghĩa", "Khuyết chữ", "Phiên âm", "Ví dụ", "Đồng nghĩa/Trái nghĩa", "Nhãn"];
    const cardsData = [cardHeaders].concat(
        cards.map(c => [
            decks.find(d => d.id === c.deckId)?.name || '',
            c.cardType,
            c.front,
            c.back,
            c.vocabularyWord || '',
            c.definition || '',
            c.cloze || '',
            c.phonetic || '',
            c.example || '',
            c.synonymsAntonyms || '',
            c.tags?.join(', ') || ''
        ])
    );
    const wsCards = XLSX.utils.aoa_to_sheet(cardsData);
    XLSX.utils.book_append_sheet(wb, wsCards, "Thẻ");

    XLSX.writeFile(wb, `anki_backup_${new Date().toISOString().slice(0, 10)}.xlsx`);
};
