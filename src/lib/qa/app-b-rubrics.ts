export type RubricKey = "Upper" | "KG" | "Lower" | "Secondary";

export interface RubricIndicatorDef {
  name: string;
  focus: string;
  scores: Record<0 | 1 | 2 | 3, string>;
}

export interface RubricDomainDef {
  title: string;
  indicators: RubricIndicatorDef[];
}

export const APP_B_SCHOOL_DATA: Record<string, Record<string, string[]>> = {
  "200 Street": {
    KG: [
      "Tr. Culent",
      "Tr. Asma",
      "Tr. Zuhuur",
      "Tr. Monira",
      "Tr. Shukri",
      "Tr. Hodan",
      "Tr. Maha",
      "Tr. Edith",
      "Tr. Jackline",
      "Tr. Everline",
      "Tr. Judy",
      "Tr. Winnie",
    ],
    "Lower Primary": [
      "Tr. Alvine",
      "Tr. Jannet",
      "Tr. Mercy",
      "Tr. Vyonne",
      "Tr. Gladys",
      "Tr. Amina",
      "Tr. Emily",
      "Tr. Mariam",
      "Tr. Abiir",
      "Tr. Hassan",
      "Tr. Marwa",
    ],
    "Upper Primary": [
      "Tr. Peter",
      "Tr. Pius",
      "Tr. James",
      "Tr. Nickey",
      "Tr. Boyd",
      "Tr. Anne",
      "Tr. Andrew",
      "Tr. Hassan",
      "Tr. Hoodo",
      "Tr. Abdalla",
      "Tr. Mustafe",
      "Tr. Winnie",
      "Tr. Anene",
      "Tr. Hadiya",
      "Tr. Abdirahim",
      "Tr. Nadia",
      "Tr. Mohamed",
      "Tr. Suad",
      "Tr. Mary",
      "Tr. Dominic",
    ],
  },
  "Sacadadiin Campus": {
    "Lower Primary": [
      "Joseph Mburu",
      "Jeremiah Ojaga",
      "Dorothy Auma",
      "Dennis Kubally",
      "Eugene Ingonga",
      "Neil Akeem",
      "Nada Jama",
      "Iman Ali",
      "Ibtisam Ahmed",
      "Abdiaziz Yasin",
      "Charity Makena",
      "Vallary Chesang",
      "Sylvia Mwende",
      "Doreen Imali",
      "Baraka Chiko",
      "Rose Adhiambo",
      "Ahlam Mohamed",
      "Salwa Mohamed",
      "Khadra Ahmed",
      "Maryam Muhumed",
      "Betty Kamala",
      "Getrude Ocharo",
      "Josephine Nyabuto",
      "Sheila Lukwa",
      "Sylvia Moikut",
      "Charleen Aura",
      "Hibo Ahmed",
      "Rawda Yousuf",
      "Muna Mohamed",
      "Ihsan Abdisalan",
      "Mahdi Muhumed",
      "Alice Kerubo",
      "Jackline Okongo",
      "Lavender Shikanda",
      "Sheila Chebet",
      "Hilda Jepkosgei",
      "Gentrix Muteshi",
      "Muwahib Ismail",
      "Mohamed Ahmed",
      "Rahma Abdallah",
      "Hanan Mohamed",
      "Naima Adan",
      "Sarah Mohamed",
      "Huda Nuh",
      "Mona Mohamed",
      "Asli Abdalla",
    ],
  },
  "Main KG": {
    KG: [
      "Veronica Kanyi",
      "Lucy Onyango",
      "Janet Ogoncha",
      "Lornah Mong'are",
      "Emily Matakaya",
      "Linet Okumu",
      "Faith Owino",
      "Rachael Mwangi",
      "Redempta Omondi",
      "Grace Ogutu",
      "Evarlyne Otieno",
      "Maryanne Mwangi",
      "Leah Ombere",
      "Norah Onyancha",
      "Selphine Luleyi",
      "Lucy Mwakiuna",
      "Siraad Abdi",
      "Hamda Gouled",
      "Huda Ahmed",
      "Roda Ali",
      "Samira Mohamed",
      "Sara Ali",
      "Rahma Aaden",
      "Mumtas Ahmed",
      "Hibaaq Ahmed",
      "Intisaar",
      "Shukri Mohumed",
      "Najma Mohamoud",
      "Zainab Ahmed",
      "Kawsar Mohamud",
      "Farah Farah",
      "Awo Nour",
    ],
  },
  "Masalaha KG": {
    KG: [
      "Iris Undisa",
      "Prisca Wafula",
      "Angella Osewe",
      "Hyrine Nyamwanga",
      "Elizabeth Odera",
      "Sarah Nyongesa",
      "Xafsa Diriiye",
      "Hamda Mohamed",
      "Ahlam Bakri",
      "Hamda Darood",
      "Faadumo Hussein",
      "Ayan Abdi",
      "Rahma Nour",
      "Amina Mohamed",
      "Sumaya Ali",
    ],
    "Grade 1 (Lower Primary)": ["Jane Kiilu", "Maha Tahar"],
  },
  "Masalaha Primary": {
    "Lower Primary": [
      "Benjamin",
      "Festus",
      "Jackline",
      "Hamda",
      "John",
      "Tamadar",
      "Sharon",
      "Omar",
      "Mike",
      "Fati",
      "Nelson",
      "Mukhtar",
      "Valarie",
      "Rumana",
      "Alex",
      "Byron",
      "Abigael",
      "Mohamed Nassir",
      "Ibrahim Mohamed",
      "Tr. Habi",
    ],
    "Upper Primary": [
      "Benjamin",
      "Festus",
      "Jackline",
      "Hamda",
      "John",
      "Tamadar",
      "Sharon",
      "Omar",
      "Mike",
      "Fati",
      "Nelson",
      "Mukhtar",
      "Valarie",
      "Rumana",
      "Alex",
      "Byron",
      "Abigael",
      "Mohamed Nassir",
      "Ibrahim Mohamed",
      "Tr. Habi",
    ],
  },
  "Masalaha Secondary": {
    Secondary: [],
  },
  "Badacas Secondary Boys Section": {
    Secondary: [
      "Abdikarim Ismail",
      "Aflah Abdikadir",
      "Aladin Faki",
      "Antony Musebe",
      "Boniface Nyabuto",
      "Brian Oduor",
      "Charles Njonjo",
      "Dennis Mwangi",
      "Francis Lusabe",
      "Ibrahim Wafula",
      "Japheth Maina",
      "Kyalo Antony",
      "Laurine Achieng Owino",
      "Oscar Chogo",
      "Romeo Kanyangi",
      "Simon Ngalama",
      "Tendo Eresa",
      "Timothy Ochoko",
      "Victor Olero",
    ],
  },
  "Badacas Secondary Girls Section": {
    Secondary: [],
  },
  "Badacas Upper Primary": {
    "Upper Primary": [],
  },
  "New Hargeisa Campus": {
    KG: [
      "Bettysila Egesa",
      "Purity Pendo",
      "Cornelia Achitsa",
      "Priscila Chelimo",
      "Jill Omaido",
      "Muna",
      "Hanna",
      "Eman",
      "Hamada",
      "Hanna Ismail",
      "Rakia",
    ],
    "Lower Primary": [
      "Velma Adaki",
      "Valentine Okumu",
      "Elizabeth Ojwang",
      "Hazina Akhulunya",
      "Ivy Chepkirui",
      "Emmaculate Vuhu",
      "Yvonne Shikanga",
      "Broderick Umoja",
      "Jamaac",
      "Abdillahi",
      "Maryam",
      "Abirr",
      "Hanan",
      "Khalid",
      "Mumtaz",
    ],
    "Upper Primary": [
      "Allan Kahi",
      "Jared Jactone",
      "Elvis Lang’at",
      "Kevin Lubembe",
      "Obadiah Bett",
      "Dennis Jamwaka",
      "Brian Nashon",
      "Mowlid Hussein",
      "Sakariye Jamaac",
      "Hafsa Siciid",
      "Peter Kirubi",
      "Reanson Isalano",
      "Halimo Jamaac",
      "Ahmed",
    ],
    Secondary: ["Phelix Okoth", "Purity", "Abdirizack", "Khalid", "Liban", "Victor"],
  },
};

const DOMAIN_1_PREPARATION: RubricDomainDef = {
  title: "DOMAIN 1: PROFESSIONAL DOCUMENTS & PREPARATION",
  indicators: [
    {
      name: "Lesson Plan",
      focus: "Are formal plans uploaded and aligned with the lesson?",
      scores: {
        3: "Has uploaded the lesson plan with all parts available and is aligned with the lesson.",
        2: "Has uploaded the lesson plan in the system but it is not aligned with the lesson being taught or has uploaded the lesson plan in the system but has some parts missing eg Lesson Objectives.",
        1: "Has prepared the lesson plan on their devise but has not uploaded in the system.",
        0: "No prepared lesson plan at all.",
      },
    },
    {
      name: "Records of Work",
      focus: "Are records updated daily and accurately reflecting executed plans?",
      scores: {
        3: "Records of Work are meticulously updated daily in the system and accurately reflect the executed lesson plans.",
        2: "The teacher maintains a fully updated and accurate personal copy of the Records of Work, but does not use the one uploaded into the system.",
        1: "Records of Work are available (either in the system or personally) but are inconsistently updated, featuring major gaps such as missing entries for more than a week.",
        0: "No Records of Work are prepared or available at all.",
      },
    },
    {
      name: "Schemes of Work",
      focus: "Are schemes uploaded and perfectly aligned with the lessons?",
      scores: {
        3: "Schemes of Work are meticulously uploaded in the system and align perfectly with the lessons being taught.",
        2: "The teacher maintains a fully aligned personal copy of the Schemes of Work, but it has not been uploaded into the system.",
        1: "Schemes of Work are available in the system but the executed lessons do not align with them, or the documents are incomplete and erroneous.",
        0: "Schemes of Work are completely missing or not prepared at all.",
      },
    },
  ],
};

const PARTICIPATION_SCORES: Record<0 | 1 | 2 | 3, string> = {
  3: "All students are actively moving, speaking, or hands-on simultaneously.",
  2: "Students participate in turns, resulting in noticeable waiting time.",
  1: "Most students sit and watch while one child or the teacher performs.",
  0: "Less than 25% student participation (Class questions only).",
};

export const APP_B_RUBRICS: Record<RubricKey, RubricDomainDef[]> = {
  Upper: [
    DOMAIN_1_PREPARATION,
    {
      title: "DOMAIN 2: LESSON STRUCTURE & DELIVERY",
      indicators: [
        {
          name: "Pacing & Activities",
          focus: "Are there varied student-centered activities?",
          scores: {
            3: "2 or more different student-centered activities per 40/35-minute lesson.",
            2: "1 student-centered activity per 40/35-minute lesson.",
            1: "Taking notes is the only activity per 40/35 minute lesson.",
            0: "No specific activity per 40/35 minute lesson.",
          },
        },
        {
          name: "Content Mastery",
          focus: "Are explanations clear and objectives achieved?",
          scores: {
            3: "Explanations are completely clear, precise, and accurate. Lesson is student-led/facilitated. Objective has been fully achieved.",
            2: "Objective partially achieved. Explanations are mostly clear and accurate. Balance of teacher-directed and student-led.",
            1: "Objectives partially achieved. Explanations generally clear but fail to clarify questions. Mostly teacher-directed.",
            0: "Objective not achieved. Explanations unclear, incomplete, or inaccurate. Completely teacher-directed.",
          },
        },
        {
          name: "Higher-Order Questioning",
          focus: "Are critical thinking questions utilized?",
          scores: {
            3: "Teacher asks 2 or more higher-level questions (e.g., analyze, evaluate, create) that require critical thinking.",
            2: "Teacher asks at least 1 higher-level question during the lesson.",
            1: "Teacher only asks basic recall, rote-memory, or standard exam-type questions.",
            0: "Questions are asked are purely rhetorical/closed ended (requiring Yes/No answers).",
          },
        },
      ],
    },
    {
      title: "DOMAIN 3: ENGAGEMENT & CHECKING FOR UNDERSTANDING (CFU)",
      indicators: [
        {
          name: "Student Participation",
          focus: "What percentage of students are participating?",
          scores: {
            3: "100% participation (via group discussion, pair share, Exit Slips, etc.).",
            2: "75% student participation (via group discussion, pair share, activities, etc.).",
            1: "50% student participation (Cold call class questions).",
            0: "25% student participation or less (Class questions only).",
          },
        },
        {
          name: "Checking Understanding",
          focus: "How is comprehension measured across the class?",
          scores: {
            3: "Includes written assessment, frequent circulation, and oral questions via cold call to gather evidence on 100% of students.",
            2: "Includes frequent circulation and oral questions via cold call to gather evidence on 50% of students or more.",
            1: "Includes oral questions with cold call on less than 50% of students.",
            0: "The teacher does not check for understanding.",
          },
        },
        {
          name: "Differentiation",
          focus: "Are struggling learners proactively supported?",
          scores: {
            3: "Explicit support structures (modified tasks, targeted 1-on-1 help) ensure struggling learners master the objective.",
            2: "Teacher provides general assistance to struggling learners when requested, but lacks proactive structures.",
            1: "Teacher acknowledges struggling learners but moves on quickly without ensuring comprehension.",
            0: "No attempt to assist struggling learners; the lesson caters only to top performers.",
          },
        },
      ],
    },
    {
      title: "DOMAIN 4: CLASSROOM MANAGEMENT & ENVIRONMENT",
      indicators: [
        {
          name: "Rapport & Feedback",
          focus: "Is feedback descriptive and given positively?",
          scores: {
            3: "Positive rapport; gives descriptive academic feedback quietly, individually, and sensitively.",
            2: "Positive rapport/respect. Conscientious about giving feedback. Routines/procedures run smoothly.",
            1: "Fair treatment/basic rapport. Feedback given but not descriptive or appropriate. Routines inefficient/unclear.",
            0: "Little to no rapport. No academic feedback or given insensitively. No evident routines.",
          },
        },
        {
          name: "Time & Transitions",
          focus: "Are transitions swift to maximize instructional time?",
          scores: {
            3: "Transitions between activities are seamless, timed, and take less than 2 minutes, maximizing instructional time.",
            2: "Transitions are managed effectively but occasionally take longer than necessary, causing minor delays. (2-3 minutes).",
            1: "Transitions are chaotic, poorly managed, or cause significant loss of instructional time. (3-4 minutes).",
            0: "No structure to transitions; class time is heavily wasted between activities. (over 4 minutes).",
          },
        },
        {
          name: "Teacher Movement",
          focus: "Does the teacher circulate the 'Power Zone'?",
          scores: {
            3: "Teacher actively circulates the entire room (the Power Zone) for the majority of independent/group work.",
            2: "Teacher moves around occasionally but spends significant time anchored to the front desk or board.",
            1: "Teacher stays at the front of the room, only moving if a student raises a hand.",
            0: "Teacher sits at the desk for the entirety of the independent work or lesson.",
          },
        },
        {
          name: "Response to Feedback",
          focus: "Do learners correct errors based on feedback?",
          scores: {
            3: "Learners routinely correct errors, improve responses or redo work following teacher feedback.",
            2: "Learners respond to feedback when prompted and demonstrate some improvement.",
            1: "Feedback is given, but learners rarely have opportunities to act on it.",
            0: "No evidence that learners receive or act upon feedback.",
          },
        },
      ],
    },
    {
      title: "DOMAIN 5: BOOK ASSESSMENT & LEARNING RESOURCES",
      indicators: [
        {
          name: "Marking & Book-Check",
          focus: "Are books marked promptly with corrections?",
          scores: {
            3: "100% of student books are marked promptly with descriptive feedback, corrections, and dates.",
            2: "Most books are marked with ticks/crosses and dates, but lack detailed written feedback or corrections.",
            1: "Books are inconsistently marked; large gaps exist between marked assignments, or dates are missing.",
            0: "Books are rarely or never marked; no evidence of teacher oversight on student work.",
          },
        },
        {
          name: "Skill Progression",
          focus: "Are handwriting and organization standards enforced?",
          scores: {
            3: "Clear, enforced standards for handwriting, organized entries, and accurate sentence/math construction.",
            2: "General standards for handwriting and organization are encouraged but inconsistently enforced.",
            1: "Minimal attention paid to how students organize their work or form their handwriting.",
            0: "Student books are chaotic, illegible, or completely disorganized with no teacher intervention.",
          },
        },
        {
          name: "Resources & Board",
          focus: "Are aids and board work structured and clear?",
          scores: {
            3: "Teaching aids are highly effective; board work is structured, easily readable, and logically organized.",
            2: "Teaching aids are used adequately; board work is mostly clear but could be better organized.",
            1: "Teaching aids are available but poorly utilized; board work is messy or hard to follow.",
            0: "No teaching aids used; board work is chaotic, illegible, or missing entirely.",
          },
        },
      ],
    },
    {
      title: "DOMAIN 6: PROFESSIONALISM & GROWTH",
      indicators: [
        {
          name: "Application of PD",
          focus: "Is recent Professional Development applied?",
          scores: {
            3: "Applies 3 new techniques or strategies learnt in recent PD sessions.",
            2: "Applies 2 new techniques or strategies learnt in recent PD sessions.",
            1: "Applies 1 new technique or strategy learnt in recent PD sessions.",
            0: "No evidence of application of new learning from recent PD sessions.",
          },
        },
        {
          name: "Professional Conduct",
          focus: "Are punctuality, dress code, and etiquette maintained?",
          scores: {
            3: "Exemplary adherence to punctuality, etiquette, and institutional dress code; communicates highly professionally.",
            2: "Adheres to basic expectations for punctuality, dress code, and communication.",
            1: "Occasional lapses in punctuality, dress code compliance, or professional communication.",
            0: "Frequent tardiness, inappropriate dress, or unprofessional conduct/communication.",
          },
        },
      ],
    },
  ],
  KG: [
    DOMAIN_1_PREPARATION,
    {
      title: "DOMAIN 2: LESSON STRUCTURE & DELIVERY",
      indicators: [
        {
          name: "Pacing & Activities",
          focus: "Are there interconnected, student-centered activities?",
          scores: {
            3: "2 or more different student-centered activities per 35-minute lesson, considering the interconnectivity of learning areas.",
            2: "1 student-centered activity per 35-minute lesson.",
            1: "Prolonged sitting or teacher-directed talking is the only activity per 35-minute lesson.",
            0: "No specific activity per 35-minute lesson.",
          },
        },
        {
          name: "Content Mastery",
          focus: "Are environmental examples used for clarity?",
          scores: {
            3: "Explanations are completely clear and accurate, using examples from the learners' environment. Lesson is student-led/facilitated. Objective is fully achieved.",
            2: "Objective partially achieved. Explanations are mostly clear and accurate. Balance of teacher-directed and student-led.",
            1: "Objectives partially achieved. Explanations generally clear but fail to clarify questions. Mostly teacher-directed.",
            0: "Objective not achieved. Explanations unclear, incomplete, or inaccurate. Completely teacher-directed.",
          },
        },
      ],
    },
    {
      title: "DOMAIN 3: ENGAGEMENT & CHECKING FOR UNDERSTANDING (CFU)",
      indicators: [
        {
          name: "Student Participation",
          focus: "What percentage of students are actively participating?",
          scores: PARTICIPATION_SCORES,
        },
        {
          name: "Checking Understanding",
          focus: "How is comprehension gathered across learners?",
          scores: {
            3: "Includes written assessment, frequent circulation, and oral questions via cold call to gather evidence on 100% of students.",
            2: "Includes frequent circulation and oral questions via cold call to gather evidence on 50% of students or more.",
            1: "Includes oral questions with cold call on less than 50% of students.",
            0: "The teacher does not check for understanding.",
          },
        },
        {
          name: "Differentiation",
          focus: "Are fast learners challenged and struggling learners aided?",
          scores: {
            3: "Explicit support structures ensure struggling learners master the objective, AND specific activities are planned to challenge fast learners.",
            2: "Teacher provides general assistance to struggling learners when requested, but lacks proactive structures.",
            1: "Teacher acknowledges struggling learners but moves on quickly without ensuring comprehension.",
            0: "No attempt to assist struggling learners; the lesson caters only to top performers.",
          },
        },
      ],
    },
    {
      title: "DOMAIN 4: CLASSROOM MANAGEMENT & ENVIRONMENT",
      indicators: [
        {
          name: "Rapport & Feedback",
          focus: "Is motivation high and behavior correction sensitive?",
          scores: {
            3: "Positive rapport; highly motivates learners and provides prompt, consistent, and sensitive correction of behaviors.",
            2: "Positive rapport/respect. Conscientious about giving feedback. Routines/procedures run smoothly.",
            1: "Fair treatment/basic rapport. Feedback given but not descriptive or appropriate. Routines inefficient/unclear.",
            0: "Little to no rapport. No academic feedback or given insensitively. No evident routines.",
          },
        },
        {
          name: "Time & Transitions",
          focus: "Are transitions swift to maximize instructional time?",
          scores: {
            3: "Transitions between activities are seamless, timed, and take less than 2 minutes, maximizing instructional time.",
            2: "Transitions are managed effectively but occasionally take longer than necessary, causing minor delays. (2-3 minutes)",
            1: "Transitions are chaotic, poorly managed, or cause significant loss of instructional time. (3-4 minutes)",
            0: "No structure to transitions; class time is heavily wasted between activities. (over 4 minutes)",
          },
        },
        {
          name: "Teacher Movement",
          focus: "Does the teacher circulate the 'Power Zone'?",
          scores: {
            3: "Teacher actively circulates the entire room (the Power Zone) for the majority of independent/group work.",
            2: "Teacher moves around occasionally but spends significant time anchored to the front desk or board.",
            1: "Teacher stays at the front of the room, only moving if a student raises a hand.",
            0: "Teacher sits at the desk for the entirety of the independent work or lesson.",
          },
        },
        {
          name: "Response to Feedback",
          focus: "Do learners correct errors based on feedback?",
          scores: {
            3: "Learners routinely correct errors, improve responses or redo work following teacher feedback.",
            2: "Learners respond to feedback when prompted and demonstrate some improvement.",
            1: "Feedback is given, but learners rarely have opportunities to act on it.",
            0: "No evidence that learners receive or act upon feedback.",
          },
        },
      ],
    },
    {
      title: "DOMAIN 5: BOOK ASSESSMENT & LEARNING RESOURCES",
      indicators: [
        {
          name: "Marking & Book-Check",
          focus: "Are books marked promptly with corrections?",
          scores: {
            3: "100% of student books are marked promptly with descriptive feedback, corrections, and dates.",
            2: "Most books are marked with ticks/crosses and dates, but lack detailed written feedback or corrections.",
            1: "Books are inconsistently marked; large gaps exist between marked assignments, or dates are missing.",
            0: "Books are rarely or never marked; no evidence of teacher oversight on student work.",
          },
        },
        {
          name: "Skill Progression",
          focus: "Are letter/number formation standards enforced?",
          scores: {
            3: "Clear, enforced standards for letter/number formation, completion of tasks, and the physical state of the books.",
            2: "General standards for formation and task completion are encouraged but inconsistently enforced.",
            1: "Minimal attention paid to how students organize their work or form their letters/numbers.",
            0: "Student books are chaotic, illegible, or completely disorganized with no teacher intervention.",
          },
        },
        {
          name: "Resources & Board",
          focus: "Are teaching aids creative and learner work displayed?",
          scores: {
            3: "Teaching aids demonstrate high aesthetic value and creativity; learners' work is actively displayed in the classroom.",
            2: "Teaching aids are used adequately; board work is mostly clear but could be better organized.",
            1: "Teaching aids are available but poorly utilized; board work is messy or hard to follow.",
            0: "No teaching aids used; board work is chaotic, illegible, or missing entirely.",
          },
        },
      ],
    },
    {
      title: "DOMAIN 6: PROFESSIONALISM & GROWTH",
      indicators: [
        {
          name: "Application of PD",
          focus: "Is recent Professional Development applied?",
          scores: {
            3: "Applies 3 new techniques or strategies learnt in recent PD sessions.",
            2: "Applies 2 new techniques or strategies learnt in recent PD sessions.",
            1: "Applies 1 new technique or strategy learnt in recent PD sessions.",
            0: "No evidence of application of new learning from recent PD sessions.",
          },
        },
        {
          name: "Professional Conduct",
          focus: "Are punctuality, dress code, and etiquette maintained?",
          scores: {
            3: "Exemplary adherence to punctuality, etiquette, and institutional dress code; communicates highly professionally.",
            2: "Adheres to basic expectations for punctuality, dress code, and communication.",
            1: "Occasional lapses in punctuality, dress code compliance, or professional communication.",
            0: "Frequent tardiness, inappropriate dress, or unprofessional conduct/communication.",
          },
        },
      ],
    },
  ],
  Lower: [
    DOMAIN_1_PREPARATION,
    {
      title: "DOMAIN 2: CLASSROOM ENVIRONMENT & MANAGEMENT",
      indicators: [
        {
          name: "Physical & Emotional Safety",
          focus: "Is the space warm, safe, and print-rich?",
          scores: {
            3: "Warm, welcoming, print-rich environment; safe space encouraging active participation.",
            2: "Safe and organized environment, but minor physical/emotional hazards or cold atmosphere.",
            1: "Environment is cluttered, unwelcoming, or lacks print-rich visual support.",
            0: "Unsafe, chaotic, or intimidating classroom environment.",
          },
        },
        {
          name: "Behavior Management",
          focus: "Is positive reinforcement used effectively?",
          scores: {
            3: "Positive reinforcement used effectively; clear rules, high compliance, gentle redirection.",
            2: "Rules established and mostly followed; minor disruptions handled with fair consistency.",
            1: "Frequent disruptions; inconsistent discipline or overly punitive reactions.",
            0: "Classroom is chaotic; teacher lacks control or uses harmful disciplinary methods.",
          },
        },
        {
          name: "Pacing & Time Management",
          focus: "Are transitions smooth without rushing?",
          scores: {
            3: "Structured timeline with smooth transitions allowing full engagement without rushing.",
            2: "Pacing is generally fine, but some activities run over or feel slightly rushed.",
            1: "Pacing is inconsistent; significant time wasted on setup or transitions.",
            0: "Unstructured; lesson runs out of time or ends far too early without structure.",
          },
        },
      ],
    },
    {
      title: "DOMAIN 3: INSTRUCTIONAL DELIVERY & PEDAGOGY",
      indicators: [
        {
          name: "Age-Appropriate Pedagogy",
          focus: "Are play-based, hands-on methods used?",
          scores: {
            3: "Uses play-based, hands-on, active learning methods suited to Lower Primary.",
            2: "Uses mixed strategies; some active learning, but relies somewhat on passive listening.",
            1: "Overly reliant on rote learning, lecturing, or seatwork inappropriate for young age.",
            0: "Passive, rigid teaching method; inappropriate for early childhood development.",
          },
        },
        {
          name: "Clarity of Instruction",
          focus: "Are language and modeling simple and explicit?",
          scores: {
            3: "Clear, simple, age-appropriate language; explicit modeling and step-by-step guidance.",
            2: "Instructions mostly clear, but some learners require repeated individual explanations.",
            1: "Instructions are confusing, vague, or delivered too quickly for the age group.",
            0: "Unclear instructions; learners do not know what to do or how to perform task.",
          },
        },
        {
          name: "Checking for Understanding",
          focus: "Are frequent, varied checks utilized?",
          scores: {
            3: "Frequent, varied checks (questions, thumbs up, individual observation) during lesson.",
            2: "Checks understanding periodically, but mainly relies on whole-class response (Yes?).",
            1: "Rarely checks for understanding; proceeds without ensuring concept grasp.",
            0: "No attempt to check understanding throughout the instructional delivery.",
          },
        },
      ],
    },
    {
      title: "DOMAIN 4: LEARNER ENGAGEMENT & DIFFERENTIATION",
      indicators: [
        {
          name: "Active Participation",
          focus: "Are nearly all learners fully engaged?",
          scores: PARTICIPATION_SCORES,
        },
        {
          name: "Differentiation & Support",
          focus: "Are tasks adapted for varied ability levels?",
          scores: {
            3: "Tasks adapted effectively for varied ability levels, supporting both struggling and advanced.",
            2: "Some effort to support struggling students, but single-path instruction dominates.",
            1: "Minimal effort to address individual learning needs; one-size-fits-all instruction.",
            0: "Ignores individual learning differences; struggling learners left behind entirely.",
          },
        },
        {
          name: "Inclusivity & Encouragement",
          focus: "Is equitable attention given to all children?",
          scores: {
            3: "Inclusive practices; equitable attention and positive encouragement given to all children.",
            2: "Generally inclusive, but attention favours certain groups or active responders.",
            1: "Excludes or ignores certain learners; biased attention or dynamic.",
            0: "Discriminatory, dismissive, or unfair treatment of specific learners.",
          },
        },
        {
          name: "Response to Feedback",
          focus: "Do learners correct or improve work?",
          scores: {
            3: "Learners routinely correct errors, improve responses or redo work following teacher feedback.",
            2: "Learners respond to feedback when prompted and demonstrate some improvement.",
            1: "Feedback is given, but learners rarely have opportunities to act on it.",
            0: "No evidence that learners receive or act upon feedback.",
          },
        },
      ],
    },
    {
      title: "DOMAIN 5: BOOK ASSESSMENT & LEARNING RESOURCES",
      indicators: [
        {
          name: "Marking & Book-Check",
          focus: "Are books marked promptly with corrections?",
          scores: {
            3: "100% of student books are marked promptly with descriptive feedback, corrections, and dates.",
            2: "Most books are marked with ticks/crosses and dates, but lack detailed written feedback or corrections.",
            1: "Books are inconsistently marked; large gaps exist between marked assignments, or dates are missing.",
            0: "Books are rarely or never marked; no evidence of teacher oversight on student work.",
          },
        },
        {
          name: "Learning Materials & Resources",
          focus: "Are diverse, engaging aids ready before class?",
          scores: {
            3: "Age-appropriate, engaging, diverse, and well-prepared visual/tactile aids ready before class.",
            2: "Adequate materials prepared, but lack variety or differentiation for diverse learners.",
            1: "Minimal materials available, poorly prepared, or not fully age-appropriate.",
            0: "No instructional materials or visual/tactile aids prepared for the lesson.",
          },
        },
        {
          name: "Skill Progression",
          focus: "Are handwriting and organization standards enforced?",
          scores: {
            3: "Clear, enforced standards for handwriting, organized entries, and accurate sentence/math construction.",
            2: "General standards for handwriting and organization are encouraged but inconsistently enforced.",
            1: "Minimal attention paid to how students organize their work or form their handwriting.",
            0: "Student books are chaotic, illegible, or completely disorganized with no teacher intervention.",
          },
        },
      ],
    },
    {
      title: "DOMAIN 6: PROFESSIONALISM & REFLECTION",
      indicators: [
        {
          name: "Professional Conduct",
          focus: "Is the teacher enthusiastic, punctual, and dressed appropriately?",
          scores: {
            3: "Punctual, appropriately dressed, respectful, and displays positive enthusiasm.",
            2: "Professional in demeanor and appearance, though enthusiasm or warmth varies.",
            1: "Lacks energy/enthusiasm, minor issues with dress, tone, or punctuality.",
            0: "Unprofessional appearance, late, disrespectful, or indifferent demeanor.",
          },
        },
        {
          name: "Application of PD",
          focus: "Is recent Professional Development applied?",
          scores: {
            3: "Applies 3 new techniques or strategies learnt in recent PD sessions.",
            2: "Applies 2 new techniques or strategies learnt in recent PD sessions.",
            1: "Applies 1 new technique or strategy learnt in recent PD sessions.",
            0: "No evidence of application of new learning from recent PD sessions.",
          },
        },
      ],
    },
  ],
  Secondary: [
    DOMAIN_1_PREPARATION,
    {
      title: "DOMAIN 2: LESSON STRUCTURE & DELIVERY",
      indicators: [
        {
          name: "Pacing & Activities",
          focus: "Are there varied student-centered activities?",
          scores: {
            3: "2 or more different student-centered activities per 40 - minute lesson.",
            2: "1 student-centered activity per 40 minute lesson.",
            1: "Taking notes is the only activity per 40 - minute lesson.",
            0: "No specific activity per 40 - minute lesson.",
          },
        },
        {
          name: "Content Mastery",
          focus: "Are explanations clear and objectives achieved?",
          scores: {
            3: "Explanations are completely clear, precise, and accurate. Lesson is student-led/facilitated. Objective has been fully achieved.",
            2: "Objective partially achieved. Explanations are mostly clear and accurate. Balance of teacher-directed and student-led.",
            1: "Objectives, partially achieved. Explanations generally clear but fail to clarify questions. Mostly teacher-directed.",
            0: "Objective not achieved. Explanations unclear, incomplete, or inaccurate. Completely teacher-directed.",
          },
        },
        {
          name: "Higher-Order Questioning",
          focus: "Are critical thinking questions utilized?",
          scores: {
            3: "Teacher asks 2 or more higher-level questions (e.g., analyze, evaluate, create) that require critical thinking.",
            2: "Teacher asks at least 1 higher-level question during the lesson.",
            1: "Teacher only asks basic recall, rote-memory, or standard exam-type questions.",
            0: "Questions are asked are purely rhetorical/closed ended (requiring Yes/No answers).",
          },
        },
      ],
    },
    {
      title: "DOMAIN 3: ENGAGEMENT & CHECKING FOR UNDERSTANDING (CFU)",
      indicators: [
        {
          name: "Student Participation",
          focus: "What percentage of students are participating?",
          scores: {
            3: "100% participation (via group discussion, pair share, Exit Slips, etc.).",
            2: "75% student participation (via group discussion, pair share, activities, etc.).",
            1: "50% student participation (Cold call class questions).",
            0: "25% student participation or less (Class questions only).",
          },
        },
        {
          name: "Checking Understanding",
          focus: "How is comprehension measured across the class?",
          scores: {
            3: "Includes written assessment, frequent circulation, and oral questions via cold call to gather evidence on 100% of students.",
            2: "Includes frequent circulation and oral questions via cold call to gather evidence on 50% of students or more.",
            1: "Includes oral questions with cold call on less than 50% of students.",
            0: "The teacher does not check for understanding.",
          },
        },
        {
          name: "Differentiation",
          focus: "Are struggling learners proactively supported?",
          scores: {
            3: "Explicit support structures (modified tasks, targeted 1-on-1 help) ensure struggling learners master the objective.",
            2: "Teacher provides general assistance to struggling learners when requested, but moves on quickly without ensuring comprehension.",
            1: "Teacher acknowledges struggling learners; the lesson caters only to top performers.",
            0: "No attempt to assist struggling learners; the lesson caters only to top performers.",
          },
        },
      ],
    },
    {
      title: "DOMAIN 4: CLASSROOM MANAGEMENT & ENVIRONMENT",
      indicators: [
        {
          name: "Rapport & Feedback",
          focus: "Is feedback descriptive and given positively?",
          scores: {
            3: "Positive rapport; gives descriptive academic feedback quietly, individually, and sensitively.",
            2: "Positive rapport/respect. Conscientious about giving feedback. Routines/procedures run smoothly.",
            1: "Fair treatment/basic rapport. Feedback given but not descriptive or appropriate. Routines inefficient/unclear.",
            0: "Little to no rapport. No academic feedback or given insensitively. No evident routines.",
          },
        },
        {
          name: "Time & Transitions",
          focus: "Are transitions swift to maximize instructional time?",
          scores: {
            3: "Transitions between activities are seamless, timed, and take less than 2 minutes, maximizing instructional time.",
            2: "Transitions are managed effectively but occasionally take longer than necessary, causing minor delays. (2-3 minutes).",
            1: "Transitions are chaotic, poorly managed, or cause significant loss of instructional time. (3-4 minutes).",
            0: "No structure to transitions; class time is heavily wasted between activities. (over 4 minutes).",
          },
        },
        {
          name: "Teacher Movement",
          focus: "Does the teacher circulate the 'Power Zone'?",
          scores: {
            3: "Teacher actively circulates the entire room (the Power Zone) for the majority of independent/group work.",
            2: "Teacher moves around occasionally but spends significant time anchored to the front desk or board.",
            1: "Teacher stays at the front of the room, only moving if a student raises a hand.",
            0: "Teacher sits at the desk for the entirety of the independent work or lesson.",
          },
        },
        {
          name: "Response to Feedback",
          focus: "Do learners correct errors based on feedback?",
          scores: {
            3: "Learners routinely correct errors, improve responses or redo work following teacher feedback.",
            2: "Learners respond to feedback when prompted and demonstrate some improvement.",
            1: "Feedback is given, but learners rarely have opportunities to act on it.",
            0: "No evidence that learners receive or act upon feedback.",
          },
        },
      ],
    },
    {
      title: "DOMAIN 5: BOOK ASSESSMENT & LEARNING RESOURCES",
      indicators: [
        {
          name: "Marking & Book-Check",
          focus: "Are books marked promptly with corrections?",
          scores: {
            3: "100% of student books are marked promptly with descriptive feedback, corrections, and dates.",
            2: "Most books are marked with ticks/crosses and dates, but lack detailed written feedback or corrections.",
            1: "Books are inconsistently marked; large gaps exist between marked assignments, or dates are missing.",
            0: "Books are rarely or never marked; no evidence of teacher oversight on student work.",
          },
        },
        {
          name: "Skill Progression",
          focus: "Are handwriting and organization standards enforced?",
          scores: {
            3: "Clear, enforced standards for handwriting, organized entries, and accurate sentence/math construction.",
            2: "General standards for handwriting and organization are encouraged but inconsistently enforced.",
            1: "Minimal attention paid to how students organize their work or form their handwriting.",
            0: "Student books are chaotic, illegible, or completely disorganized with no teacher intervention.",
          },
        },
        {
          name: "Resources & Board",
          focus: "Are aids and board work structured and clear?",
          scores: {
            3: "Teaching aids are highly effective; board work is structured, easily readable, and logically organized.",
            2: "Teaching aids are used adequately; board work is mostly clear but could be better organized.",
            1: "Teaching aids are available but poorly utilized; board work is messy or hard to follow.",
            0: "No teaching aids used; board work is chaotic, illegible, or missing entirely.",
          },
        },
      ],
    },
    {
      title: "DOMAIN 6: PROFESSIONALISM & GROWTH",
      indicators: [
        {
          name: "Application of PD",
          focus: "Is recent Professional Development applied?",
          scores: {
            3: "Applies 3 new techniques or strategies learnt in recent PD sessions (e.g., Wait Time, Cold Call, No Opt-Out, Power Zone circulation).",
            2: "Applies 2 new techniques or strategies learnt in recent PD sessions.",
            1: "Applies 1 new technique or strategy learnt in recent PD sessions.",
            0: "No evidence of application of new learning from recent PD sessions.",
          },
        },
        {
          name: "Professional Conduct",
          focus: "Are punctuality, dress code, and etiquette maintained?",
          scores: {
            3: "Exemplary adherence to punctuality, etiquette, and institutional dress code; communicates highly professionally.",
            2: "Adheres to basic expectations for punctuality, dress code, and communication.",
            1: "Occasional lapses in punctuality, dress code compliance, or professional communication.",
            0: "Frequent tardiness, inappropriate dress, or unprofessional conduct/communication.",
          },
        },
      ],
    },
  ],
};

export const APP_B_OBSERVER_GROUPS: Array<{ label: string; names: string[] }> = [
  {
    label: "Quality Assurance",
    names: ["Kimutai Nelson", "Mohamed Ali Mohamed", "Mahdi Mohamoud Said"],
  },
  {
    label: "Principals",
    names: ["Aggrey Masiva", "Eric Amisi", "Fred Meyo", "Joseph Odhiambo"],
  },
  {
    label: "Headteachers",
    names: [
      "Wafula Godfrey",
      "Justice Masolo",
      "Chrispus Anene",
      "Mukhtar Masheti",
      "Sylvia Ngei",
      "Janet Muritu",
      "Vivianne Muhonja",
      "Valerie Obware",
    ],
  },
];

export const APP_B_OBSERVER_TITLES: Record<string, string> = {
  "Kimutai Nelson": "HOD - QA",
  "Hassan Opio": "Head of Arabic (Former)",
  "Mohamed Ali Mohamed": "QA",
  "Mahdi Mohamoud Said": "QA",
  "Aggrey Masiva": "Principal",
  "Eric Amisi": "Principal",
  "Fred Meyo": "Principal",
  "Joseph Odhiambo": "Principal",
  "Wafula Godfrey": "Headteacher",
  "Justice Masolo": "Headteacher",
  "Chrispus Anene": "Headteacher",
  "Janet Muritu": "Headteacher",
  "Mukhtar Masheti": "Headteacher",
  "Sylvia Ngei": "Headteacher",
  "Vivianne Muhonja": "Headteacher",
  "Valerie Obware": "Headteacher",
};

export const APP_B_TITLE_OPTIONS = [
  "QA",
  "HOD - QA",
  "Education Manager",
  "Headteacher",
  "Principal",
] as const;

export const APP_B_OBS_TYPES = ["Routine", "Follow-up", "Support"] as const;

export const APP_B_MARKS_ROLES = [
  "QA",
  "HOD - QA",
  "Education Manager",
  "Headteacher",
  "Principal",
] as const;

export function rubricTypeForSection(section: string): RubricKey {
  if (section.includes("KG") || section.includes("Play")) return "KG";
  if (section.includes("Upper")) return "Upper";
  if (section.includes("Second") || section.includes("High")) return "Secondary";
  return "Lower";
}

export function classHintForRubric(rubric: RubricKey): string {
  switch (rubric) {
    case "KG":
      return "e.g. Reception PP1 Pequi";
    case "Upper":
      return "e.g. Grade 6 Vision, Grade 8 Passion";
    case "Secondary":
      return "e.g. Year 10 Justice, Foundation, Form 4, A Level";
    default:
      return "e.g. Grade 3 Pinnacle, Grade 4 Velvet";
  }
}

export function getRotationalElmCode(dateInput?: string | null): string {
  let ymStr = "";
  const m = String(dateInput || "")
    .trim()
    .match(/^(\d{4})-(\d{2})/);
  if (m) {
    ymStr = m[1] + m[2];
  } else {
    const d = dateInput ? new Date(dateInput) : new Date();
    const valid = isNaN(d.getTime()) ? new Date() : d;
    ymStr =
      String(valid.getUTCFullYear()) + String(valid.getUTCMonth() + 1).padStart(2, "0");
  }
  const seed = Number(ymStr) || 202611;
  const codeNum = 100 + ((seed * 73 + 37) % 900);
  return `ELM-${codeNum}`;
}

export function luhnCheckDigit11(digits11: string): number {
  let sum = 0;
  for (let i = 10; i >= 0; i--) {
    let n = digits11.charCodeAt(i) - 48;
    if ((10 - i) % 2 === 0) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
  }
  return (10 - (sum % 10)) % 10;
}

export function generateVerificationDigits12(existingDigits: Set<string>): string {
  for (let tries = 0; tries < 60; tries++) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    const digits: number[] = [];
    for (let i = 0; i < bytes.length && digits.length < 11; i++) {
      const b = bytes[i];
      if (digits.length === 0) {
        if (b >= 252) continue;
        digits.push(1 + (b % 9));
      } else {
        if (b >= 250) continue;
        digits.push(b % 10);
      }
    }
    while (digits.length < 11) {
      digits.push(digits.length === 0 ? 1 : 0);
    }
    const base11 = digits.join("");
    const full12 = `${base11}${luhnCheckDigit11(base11)}`;
    if (!existingDigits.has(full12)) {
      return full12;
    }
  }
  throw new Error("Could not generate a unique verification number.");
}

export function normalizeTeacherLookupKey(name: string): string {
  return String(name || "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/^tr\.?\s*/i, "");
}

const TEACHER_TITLE_PREFIX_RE =
  /^(?:tr|teacher|mr|mrs|ms|miss|dr|prof|ustad|ustaad|ustadh|sheikh|sh)\.?(?:\s+|$)/i;

export interface TeacherNameValidationResult {
  valid: boolean;
  hasTitlePrefix: boolean;
  partCount: number;
  strippedName: string;
  cleanedFullName: string;
  message: string;
}

/**
 * Enforces that every observed teacher has at least two proper names
 * and does not include honorific prefixes such as "Tr.", "Tr", or "Teacher".
 */
export function validateTwoPartTeacherName(rawName: string): TeacherNameValidationResult {
  const normalized = String(rawName || "").replace(/\s+/g, " ").trim();
  const hasTitlePrefix = TEACHER_TITLE_PREFIX_RE.test(normalized);
  let stripped = normalized;
  while (TEACHER_TITLE_PREFIX_RE.test(stripped)) {
    stripped = stripped.replace(TEACHER_TITLE_PREFIX_RE, "").trim();
  }
  const parts = stripped
    .split(/\s+/)
    .filter((p) => p.length > 0 && /[a-zA-Z\u0600-\u06FF]/.test(p));
  const partCount = parts.length;

  if (hasTitlePrefix && partCount < 2) {
    return {
      valid: false,
      hasTitlePrefix,
      partCount,
      strippedName: stripped,
      cleanedFullName: stripped,
      message:
        'Please remove titles such as "Tr." or "Teacher" and enter the teacher\'s full name using at least two names (First Name and Surname) before submitting.',
    };
  }
  if (hasTitlePrefix) {
    return {
      valid: false,
      hasTitlePrefix,
      partCount,
      strippedName: stripped,
      cleanedFullName: stripped,
      message:
        'Please remove titles such as "Tr." or "Teacher" so only the teacher\'s full name (First Name and Surname) is recorded before submitting.',
    };
  }
  if (partCount < 2) {
    return {
      valid: false,
      hasTitlePrefix,
      partCount,
      strippedName: stripped,
      cleanedFullName: stripped,
      message:
        "Please update the teacher's name to include at least two full names (First Name and Surname) instead of a single name before submitting.",
    };
  }

  return {
    valid: true,
    hasTitlePrefix: false,
    partCount,
    strippedName: stripped,
    cleanedFullName: stripped,
    message: "",
  };
}
