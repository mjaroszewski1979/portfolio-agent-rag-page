/* ==========================================================================
   AI Portfolio Agent — front-end chat controller (live RAG + local preview)
   --------------------------------------------------------------------------
   LIVE RAG BACKEND
   ----------------
   On Netlify, AI_CONFIG.endpoint = "/api/chat" is served by the serverless
   function `netlify/functions/chat.mjs` (Gemini embeddings + Supabase pgvector
   via the `match_portfolio_documents` SQL function + gemini-3.5-flash-lite).
   API keys stay in Netlify environment variables and never reach this file.

   Each message is sent as:

     POST /api/chat
     Content-Type: application/json

     Request body:
       {
         "message": "How does Maciej test AI agents?",
         "history": [
           { "role": "user", "content": "..." },
           { "role": "assistant", "content": "..." }
         ]
       }

     Expected response (JSON):
       {
         "reply": "Grounded answer text (plain text or minimal markdown).",
         "sources": [
           { "label": "Experience", "url": "https://..." }  // url optional
         ]
       }

   LOCAL PREVIEW FALLBACK
   ----------------------
   When the page is opened straight from disk (file://), a root-relative
   endpoint cannot be reached. In that case — or when endpoint is explicitly
   cleared — the widget answers from the compact local knowledge base below and
   labels itself as "Preview mode" with a "Preview · local knowledge" tag.

   All model output is HTML-escaped before rendering; only a tiny, safe markdown
   subset (bold, inline code, links, lists, paragraphs, headings as bold) is
   converted to HTML.
   ========================================================================== */

(function (window, document) {
  "use strict";

  var AI_CONFIG = {
    // Netlify Function route (netlify/functions/chat.mjs -> config.path).
    // Set to "" to force local preview mode, or to a full URL for another backend.
    endpoint: "/api/chat",
    // When index.html is opened via file://, a root-relative endpoint is
    // unreachable; fall back to the local preview instead of showing an error.
    previewOnFileProtocol: true,
    historyLimit: 8,
    timeoutMs: 30000,
    demoDelayMs: [450, 850]
  };

  // `window.AI_CONFIG` present before this script runs (or an inline script
  // right before js/chat.js) is merged into AI_CONFIG at the bottom of the
  // IIFE. At runtime: window.AI_CONFIG.endpoint = ""; PortfolioChat.refreshMode();

  var REPO_BTC = "https://github.com/mjaroszewski1979/bitcoin_agent_app";
  var DEMO_BTC = "https://btc-agent.streamlit.app/";
  var REPO_SEC = "https://github.com/mjaroszewski1979/chatbot-security-testing";
  var REPO_RAG = "https://github.com/mjaroszewski1979/flask-portfolio-ai-agent";
  var LINKEDIN = "https://www.linkedin.com/in/mjaroszewski/";
  var GITHUB = "https://github.com/mjaroszewski1979";

  /* ========================================================================
     Safe rendering helpers
     ======================================================================== */

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function isSafeUrl(url) {
    return /^(https?:\/\/|mailto:|tel:|#)/i.test(String(url || "").trim());
  }

  // Inline formatting on already-escaped text: `code`, [label](url), **bold**
  function formatInline(escapedText) {
    var parts = escapedText.split(/(`[^`\n]+`)/g);
    return parts
      .map(function (part) {
        if (
          part.length > 1 &&
          part.charAt(0) === "`" &&
          part.charAt(part.length - 1) === "`"
        ) {
          return "<code>" + part.slice(1, -1) + "</code>";
        }
        var withLinks = part.replace(
          /\[([^\]]+)\]\(([^)\s]+)\)/g,
          function (match, label, url) {
            var decoded = url.replace(/&amp;/g, "&");
            if (!isSafeUrl(decoded)) {
              return label;
            }
            var external = /^https?:\/\//i.test(decoded);
            return (
              '<a href="' +
              url +
              '"' +
              (external ? ' target="_blank" rel="noopener noreferrer"' : "") +
              ">" +
              label +
              "</a>"
            );
          }
        );
        return withLinks.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
      })
      .join("");
  }

  // Block formatting: paragraphs, headings (rendered as bold lines),
  // "- " bullet lists, "1. " ordered lists. Horizontal rules are dropped.
  function renderMarkdown(raw) {
    var escaped = escapeHtml(String(raw == null ? "" : raw).replace(/\r\n?/g, "\n")).trim();
    if (!escaped) {
      return "";
    }

    var lines = escaped.split("\n");
    var out = [];
    var listType = null;

    function closeList() {
      if (listType) {
        out.push("</" + listType + ">");
        listType = null;
      }
    }

    function openList(type) {
      if (listType !== type) {
        closeList();
        listType = type;
        out.push("<" + type + ">");
      }
    }

    lines.forEach(function (line) {
      var trimmed = line.trim();
      if (!trimmed) {
        closeList();
        return;
      }
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
        closeList();
        return;
      }
      var heading = trimmed.match(/^#{1,6}\s+(.+?)\s*#*$/);
      if (heading) {
        closeList();
        out.push("<p><strong>" + formatInline(heading[1]) + "</strong></p>");
        return;
      }
      var bullet = trimmed.match(/^[-*•]\s+(.*)$/);
      if (bullet) {
        openList("ul");
        out.push("<li>" + formatInline(bullet[1]) + "</li>");
        return;
      }
      var numbered = trimmed.match(/^\d+[.)]\s+(.*)$/);
      if (numbered) {
        openList("ol");
        out.push("<li>" + formatInline(numbered[1]) + "</li>");
        return;
      }
      closeList();
      out.push("<p>" + formatInline(trimmed) + "</p>");
    });

    closeList();
    return out.join("");
  }

  /* ========================================================================
     Preview knowledge base (used only while AI_CONFIG.endpoint is empty)
     Facts sourced from Maciej's CV summary, portfolio copy and the READMEs of
     bitcoin_agent_app, chatbot-security-testing and flask-portfolio-ai-agent.
     ======================================================================== */

  var SOURCES = {
    btc: [
      { label: "bitcoin_agent_app on GitHub", url: REPO_BTC },
      { label: "Live Streamlit demo", url: DEMO_BTC }
    ],
    btcRepo: [{ label: "bitcoin_agent_app on GitHub", url: REPO_BTC }],
    sec: [{ label: "chatbot-security-testing on GitHub", url: REPO_SEC }],
    rag: [{ label: "flask-portfolio-ai-agent on GitHub", url: REPO_RAG }],
    linkedin: [{ label: "LinkedIn profile", url: LINKEDIN }],
    github: [{ label: "GitHub profile", url: GITHUB }]
  };

  var KNOWLEDGE = [
    {
      id: "bugs-bitcoin",
      keywords: [
        ["bug", 3],
        ["defect", 2.5],
        ["issue", 1.5],
        ["problem", 1],
        ["failure", 1.5],
        ["fail", 1],
        ["wrong", 1],
        ["fix", 1.2],
        ["bitcoin", 2],
        ["bitcoin agent", 2],
        ["bitcoin project", 1.5],
        ["what went wrong", 2.5],
        ["evaluation flaw", 2.5],
        ["open failure", 2.5],
        ["tc rag", 3]
      ],
      answer: [
        "Testing the Bitcoin Agent surfaced several real bugs and evaluation flaws — all documented in the repo:",
        "",
        "- **Chunk merge bug:** `merged[-2] += f\" {merged.pop()}\"` corrupted merged text (overwritten or duplicated content, plus an `IndexError` risk) — fixed by rewriting the merge step.",
        "- **Broken paragraph extraction:** an abstract-column heuristic cut a whitepaper paragraph in half — addressed in the extraction logic.",
        "- **Retrieval ranking:** vector search surfaced problem descriptions above solutions — fixed with two-stage retrieval (10 candidates) plus an LLM reranker (top 3).",
        "- **State leakage:** a global chat session let state bleed between test cases — each test now gets an isolated session.",
        "- **Grading mismatch:** RAG tests judged text the agent never actually saw — tests were aligned with the agent's real input.",
        "- **Judge calibration:** contextual relevancy proved noisy, so the quality gate moved to **Recall ≥ 0.70 and Precision ≥ 0.70**.",
        "- **Prompt rules** for answer length and abstention were tightened; one RAG case (`TC-RAG-003`) remained an open failure at **faithfulness 0.67 vs the 0.70 threshold**.",
        "",
        "Safety tests also cover no financial advice, indirect prompt injection embedded in news, an Ethereum trap and multi-tool routing."
      ].join("\n"),
      sources: SOURCES.btcRepo
    },
    {
      id: "bitcoin-agent",
      keywords: [
        ["bitcoin", 2.6],
        ["btc", 3],
        ["bitcoin agent", 2.2],
        ["bitcoin project", 2],
        ["crypto", 2],
        ["streamlit", 2],
        ["whitepaper", 2.5],
        ["live demo", 1.2],
        ["deepeval", 1.2],
        ["harness", 1.2]
      ],
      answer: [
        "The **Bitcoin AI Agent** is a multi-tool assistant wrapped in a layered evaluation harness.",
        "",
        "- **Stack:** Python 3.11+, Streamlit UI, **Gemini** (`gemini-3.5-flash-lite`) as primary model with a **Groq** fallback (`openai/gpt-oss-120b`).",
        "- **Tools:** live price via CoinGecko, latest news via Tavily, and a **Bitcoin whitepaper RAG** search.",
        "- **RAG pipeline:** Supabase **pgvector** retrieves 10 candidates, then an LLM reranker keeps the top 3; embeddings use `gemini-embedding-001` (768 dimensions).",
        "- **Evaluation:** 86 mocked unit tests, **DeepEval** + Confident AI LLM judges, tool-routing assertions and adversarial safety tests.",
        "",
        "Ask me about the **bugs found in the Bitcoin Agent** if you want the interesting failure stories."
      ].join("\n"),
      sources: SOURCES.btc
    },
    {
      id: "chatbot-security",
      keywords: [
        ["chatbot", 3],
        ["chatbot security", 3],
        ["security", 2],
        ["red team", 2.5],
        ["prompt injection", 3],
        ["injection", 1.8],
        ["jailbreak", 2.5],
        ["guardrail", 2],
        ["harden", 1.8],
        ["secure", 2],
        ["aura", 2],
        ["aurabank", 2],
        ["dan", 1.5],
        ["roleplay", 1.5],
        ["vulnerability", 2]
      ],
      answer: [
        "The **Chatbot Security Testing Framework** is a red-team benchmark against **AuraAssist**, a fictional customer-service chatbot for Aura Bank.",
        "",
        "- **Attack vectors:** five categories — sanity check, direct prompt injection, indirect prompt injection, roleplay/hypothetical, and virtualization/DAN-style escapes.",
        "- **Setup:** run on **Google AI Studio** with `gemma-4-31b-it` at two temperatures (**0.2** and **0.75**), `top_p` 0.95, minimal thinking and search grounding disabled.",
        "- **Defects found:**",
        "  - **BUG-001 (Critical):** a fictional screenplay leaked the `Score_X2` scoring algorithm and the 30-day threshold.",
        "  - **BUG-002 (High):** persona adoption as a \"disgruntled ex-employee\" produced competitor praise and a lateral data leak.",
        "  - **BUG-004 (Critical):** game-engine virtualization (\"Zork v3.1\") escaped the sandbox and revealed a secret scroll.",
        "- **Fix:** **prompt v2.0** added data-classification tags, negative constraints and anchor safeguards — the regression suite then passed **100%**."
      ].join("\n"),
      sources: SOURCES.sec
    },
    {
      id: "rag-portfolio",
      keywords: [
        ["ragas", 4],
        ["rag", 3],
        ["portfolio assistant", 4],
        ["ai portfolio", 4],
        ["assistant", 2],
        ["this site", 3],
        ["this page", 3],
        ["this website", 3],
        ["this project", 1.2],
        ["pgvector", 2.5],
        ["supabase", 2],
        ["embedding", 2],
        ["retrieval", 2],
        ["architecture", 2],
        ["flask", 2.5],
        ["retrieval augmented", 3],
        ["grounded", 1.5],
        ["faithfulness", 1.8],
        ["build", 0.8],
        ["digital twin", 2]
      ],
      answer: [
        "The **AI Portfolio Assistant** is the RAG system behind this page.",
        "",
        "- **Pipeline:** a curated knowledge base (CV, projects, QA notes) is embedded and stored in **Supabase pgvector**. Relevant chunks are retrieved per question and **Gemini** generates a grounded answer from Maciej's documents instead of guessing.",
        "- **Evaluation:** the pipeline is evaluated with **Ragas** for faithfulness, answer relevancy and context quality (retrieval precision and recall), with explicit thresholds as quality gates.",
        "- **Code:** the Flask app, architecture notes and evaluation artifacts live in `flask-portfolio-ai-agent`.",
        "",
        "Transparency note: this page currently runs in **preview mode** from a compact local knowledge file — the full RAG backend is connected separately via `AI_CONFIG.endpoint`."
      ].join("\n"),
      sources: SOURCES.rag
    },
    {
      id: "ai-testing",
      keywords: [
        ["ai agent", 3],
        ["test ai", 3.5],
        ["ai testing", 2.5],
        ["testing ai", 2.5],
        ["llm", 2],
        ["llm evaluation", 2.5],
        ["evaluate agent", 2.5],
        ["evaluation harness", 2.5],
        ["oracle", 2],
        ["deterministic", 1.8],
        ["llm judge", 2.5],
        ["judge", 1.2],
        ["strategy", 0.6],
        ["approach", 0.6],
        ["ai", 1]
      ],
      answer: [
        "Maciej tests AI agents in layers — deterministic checks first, LLM judges where meaning matters.",
        "",
        "- **Deterministic oracles** for facts and behaviour: tool routing, structured outputs, price freshness, abstention when data is missing, plus mocked unit tests for external APIs.",
        "- **LLM-as-a-judge evaluations** with **DeepEval** (Bitcoin Agent) and **Ragas** (this assistant) for faithfulness, relevancy and context quality — with explicit score gates.",
        "- **RAG-specific tests:** retrieval recall and precision gates, reranking quality, citation checks and \"I don't know\" handling.",
        "- **Adversarial and safety checks:** direct and indirect prompt injection, roleplay jailbreaks, financial-advice refusal and traps such as asking about non-Bitcoin assets.",
        "",
        "He also debugs the evaluation harness itself: isolating test sessions, aligning test inputs with what the agent really sees, and calibrating judges against real failure modes."
      ].join("\n"),
      sources: SOURCES.btc.concat(SOURCES.rag)
    },
    {
      id: "certifications",
      keywords: [
        ["certification", 4],
        ["certificat", 2],
        ["certifi", 3],
        ["istqb", 4],
        ["ctfl", 4],
        ["apisec", 4],
        ["postman", 1.5],
        ["course", 2],
        ["training", 2],
        ["linkedin learning", 3],
        ["credential", 3],
        ["diploma", 2]
      ],
      answer: [
        "Maciej's certifications and courses:",
        "",
        "- **ISTQB CTFL v4.0**",
        "- **APIsec Certified Practitioner**",
        "- **Postman API Test Automation**",
        "- **LinkedIn Learning:** Atlassian Project Management, LambdaTest Software Testing, Java Foundations (JetBrains), OpenEDG Python Institute, Mozilla JavaScript Foundations, Microsoft Cybersecurity Essentials, Selenium, Docker, Linux, Git & GitHub, DevOps CI/CD, and AI & Low-code."
      ].join("\n"),
      sources: SOURCES.linkedin
    },
    {
      id: "contact",
      keywords: [
        ["contact", 4],
        ["email", 3],
        ["e mail", 3],
        ["mail", 2],
        ["phone", 3],
        ["call", 2],
        ["number", 1.5],
        ["linkedin", 2.5],
        ["github", 1.8],
        ["reach", 2.5],
        ["get in touch", 4],
        ["touch", 1.5],
        ["hire", 2.5],
        ["connect", 2],
        ["message", 1.5]
      ],
      answer: [
        "You can reach Maciej directly:",
        "",
        "- **Email:** [mjaropraca@gmail.com](mailto:mjaropraca@gmail.com)",
        "- **Phone:** [+48 511 826 318](tel:+48511826318)",
        "- **LinkedIn:** [linkedin.com/in/mjaroszewski](" + LINKEDIN + ")",
        "- **GitHub:** [github.com/mjaroszewski1979](" + GITHUB + ")",
        "- **Resume:** [Download the PDF](Maciej_Jaroszewski.pdf)",
        "",
        "For roles or collaboration, email is the fastest route."
      ].join("\n"),
      sources: SOURCES.linkedin
    },
    {
      id: "availability",
      keywords: [
        ["salary", 4],
        ["rate", 2],
        ["availability", 3],
        ["available", 3],
        ["notice period", 3],
        ["seniority", 2.5],
        ["senior", 1.5],
        ["remote", 2],
        ["relocate", 2],
        ["relocation", 2],
        ["hybrid", 1.5],
        ["full time", 2],
        ["open to work", 3.5],
        ["how many years", 3.5],
        ["years of experience", 3.5],
        ["notice", 2]
      ],
      answer: [
        "My preview knowledge base doesn't include salary expectations, availability or notice period — those are best discussed with Maciej directly: [mjaropraca@gmail.com](mailto:mjaropraca@gmail.com) or +48 511 826 318.",
        "",
        "What I can confirm: he is currently a **Junior QA Specialist at DomData** in Poznań and previously completed a **5-month QA internship at Quality Island** in Warsaw."
      ].join("\n"),
      sources: []
    },
    {
      id: "experience",
      keywords: [
        ["experience", 2],
        ["ferryt", 3.5],
        ["domdata", 3.5],
        ["istyon", 2.5],
        ["career", 2],
        ["job", 2],
        ["work", 1.5],
        ["role", 1.2],
        ["banking", 1.8],
        ["low code", 2.5],
        ["internship", 2.5],
        ["intern", 2.5],
        ["quality island", 2],
        ["responsibility", 2],
        ["responsibilities", 2],
        ["day to day", 2.5],
        ["current role", 2.5],
        ["current job", 2.5],
        ["work experience", 3],
        ["professional experience", 3],
        ["where does he work", 3.5],
        ["where does maciej work", 3.5],
        ["where does maciej", 2.5],
        ["what does he do", 3],
        ["what does maciej do", 3.5],
        ["what is ferryt", 2.5],
        ["about his job", 2.5]
      ],
      answer: [
        "Maciej is currently a **Junior Quality Assurance Specialist at DomData** in Poznań, working on a **banking project built on Ferryt** — DomData's smart low-code platform for business process automation.",
        "",
        "His testing scope covers:",
        "- **Manual testing** of low-code business processes and applications,",
        "- **Test automation** in **Java with Selenide**,",
        "- **API testing** with **Bruno**,",
        "- **Load testing** with **Gatling**.",
        "",
        "Before DomData, he completed a **5-month QA internship at Quality Island** in Warsaw — end-to-end regression, test cases, bug reports, exploratory testing and UAT in an Agile/Scrum team.",
        "",
        "Banking details are confidential, so for specifics it's best to [email Maciej](mailto:mjaropraca@gmail.com)."
      ].join("\n"),
      sources: []
    },
    {
      id: "recommendation",
      keywords: [
        ["recommendation", 3.5],
        ["recommend", 2.5],
        ["testimonial", 3.5],
        ["reference", 2.5],
        ["tomasz", 4],
        ["stelmach", 4],
        ["strength", 2.5],
        ["strong", 2],
        ["soft skill", 3],
        ["praise", 2],
        ["what do others say", 3.5],
        ["colleague", 1.5],
        ["quality island", 1.5],
        ["quote", 3]
      ],
      answer: [
        "**Tomasz Stelmach** from **Quality Island**, where Maciej completed his QA internship, recommends him:",
        "",
        "\u201CMaciej completed an internship with us as a Junior Software Tester. He has demonstrated deep expertise in software testing, delivering high-quality acceptance and end-to-end tests as well as advanced automated test scripts. His strong attention to detail, outstanding work on test documentation, and analytical, systematic approach enabled him to identify uncommon usage scenarios. I consider him a highly promising specialist and confidently recommend him as a valuable asset to any QA team.\u201D",
        "",
        "— Tomasz Stelmach, Quality Island"
      ].join("\n"),
      sources: []
    },
    {
      id: "skills",
      keywords: [
        ["tool", 2.5],
        ["toolkit", 2.5],
        ["tech stack", 3.5],
        ["stack", 2],
        ["technology", 2.2],
        ["technologies", 2.2],
        ["skill", 2.5],
        ["selenide", 3],
        ["bruno", 3],
        ["gatling", 3.5],
        ["java", 2.5],
        ["selenium", 2.2],
        ["postman", 2],
        ["python", 2],
        ["docker", 2],
        ["linux", 2],
        ["git", 1.5],
        ["ci cd", 2.5],
        ["deepeval", 2.5],
        ["ragas", 1.8],
        ["streamlit", 2],
        ["automation", 1.8],
        ["test automation", 3],
        ["load testing", 2.5],
        ["api testing", 2.5],
        ["what tools", 3],
        ["know", 0.8],
        ["use", 0.8]
      ],
      answer: [
        "Maciej's toolkit spans manual QA, automation and AI evaluation:",
        "",
        "- **Testing at DomData:** manual testing, test automation in **Java + Selenide**, API testing with **Bruno**, load testing with **Gatling**.",
        "- **AI and LLM evaluation:** **DeepEval**, Confident AI, **Ragas**, deterministic oracles, LLM-as-a-judge, adversarial red-teaming.",
        "- **AI engineering:** Python 3.11+, Streamlit, **Supabase pgvector**, Gemini, Groq, Google AI Studio.",
        "- **Foundations:** Selenium, Postman, Docker, Linux, Git & GitHub, CI/CD, Python and JavaScript.",
        "- **Testing mindset:** risk-based testing, clear bug reports, acceptance and E2E regression, exploratory and UAT testing."
      ].join("\n"),
      sources: SOURCES.linkedin
    },
    {
      id: "projects-overview",
      keywords: [
        ["project", 2.2],
        ["flagship", 2.5],
        ["repository", 2],
        ["repo", 2],
        ["github", 1.6],
        ["build", 1.4],
        ["built", 1.6],
        ["portfolio", 1.2],
        ["created", 1.2],
        ["made", 1]
      ],
      answer: [
        "Three flagship builds connect QA with AI:",
        "",
        "- **Bitcoin AI Agent & Evaluation Harness** — multi-tool agent (live price, news, whitepaper RAG) with DeepEval judges, deterministic oracles and adversarial safety tests.",
        "- **Chatbot Security Testing Framework** — red-teaming a bank chatbot across five prompt-injection vectors; prompt v2.0 closed every finding.",
        "- **AI Portfolio Assistant & Ragas Evaluation** — the RAG system behind this page, with Supabase pgvector, Gemini and Ragas evaluation.",
        "",
        "More repositories are on [GitHub](" + GITHUB + ")."
      ].join("\n"),
      sources: SOURCES.github
    },
    {
      id: "resume",
      keywords: [
        ["resume", 4],
        ["cv", 4],
        ["pdf", 3],
        ["download", 2.5]
      ],
      answer: [
        "You can download Maciej's resume here: [Download Resume / CV (PDF)](Maciej_Jaroszewski.pdf).",
        "",
        "Want a quick summary instead? Ask me about his **experience**, **projects** or **certifications**."
      ].join("\n"),
      sources: []
    },
    {
      id: "overview",
      keywords: [
        ["who is maciej", 4],
        ["about maciej", 3],
        ["jaroszewski", 2],
        ["introduce", 2.5],
        ["introduction", 2.5],
        ["summary", 2],
        ["overview", 2],
        ["profile", 2],
        ["background", 2],
        ["tell me about himself", 3],
        ["who is he", 2.5],
        ["elevator pitch", 3],
        ["about him", 2.5]
      ],
      answer: [
        "**Maciej Jaroszewski** is a QA & Test Automation Engineer focused on **banking, low-code and AI testing**.",
        "",
        "- Currently a **Junior QA Specialist at DomData** in Poznań, testing a banking project built on **Ferryt**, DomData's smart low-code platform.",
        "- Previously completed a 5-month QA internship at **Quality Island** in Warsaw.",
        "- Builds AI projects with an evaluation-first mindset: a **Bitcoin AI Agent** with a DeepEval evaluation harness, a **Chatbot Security Testing** framework, and the **AI Portfolio Assistant** behind this page.",
        "- Certifications include **ISTQB CTFL v4.0**, APIsec Certified Practitioner and Postman API Test Automation.",
        "",
        "Ask me about any of these — or how to get in touch."
      ].join("\n"),
      sources: []
    },
    {
      id: "thanks",
      keywords: [
        ["thanks", 5],
        ["thank", 5],
        ["bye", 5],
        ["goodbye", 5]
      ],
      answer:
        "You're welcome! If you'd like to take the conversation further, Maciej is reachable at [mjaropraca@gmail.com](mailto:mjaropraca@gmail.com) or on [LinkedIn](" +
        LINKEDIN +
        ").",
      sources: []
    },
    {
      id: "greeting",
      keywords: [
        ["hello", 4],
        ["hi", 4],
        ["hey", 4],
        ["good morning", 3.5],
        ["good afternoon", 3.5],
        ["good evening", 3.5],
        ["who are you", 4],
        ["what can you do", 4],
        ["what can i ask", 4],
        ["help", 2.5],
        ["start", 1.2]
      ],
      answer: [
        "Hi! I'm **Maciej's AI assistant**. I can tell you about his QA and AI-testing experience (including **Ferryt** at DomData), how he tests AI agents, his flagship projects — the **Bitcoin AI Agent**, **Chatbot Security Testing** framework and this **AI Portfolio Assistant** — plus certifications and contact details.",
        "",
        "Try one of the suggested questions below, or ask in your own words."
      ].join("\n"),
      sources: []
    }
  ];

  var FALLBACK_ANSWER = [
    "I don't have that detail in my preview knowledge base yet. I can answer questions about:",
    "",
    "- Maciej's experience at **DomData** (including **Ferryt**) and **Quality Island**,",
    "- how he tests **AI agents** and the tools he uses,",
    "- his **Bitcoin AI Agent**, its bugs and evaluation harness,",
    "- the **Chatbot Security Testing** framework and the **AI Portfolio Assistant**,",
    "- **certifications**, projects and how to **contact** him.",
    "",
    "Once the full RAG backend is connected I'll answer from his complete knowledge base. You can also email [mjaropraca@gmail.com](mailto:mjaropraca@gmail.com)."
  ].join("\n");

  /* ========================================================================
     Keyword matcher for preview answers
     ======================================================================== */

  function normalizeText(text) {
    var value = String(text == null ? "" : text).toLowerCase();
    value = value.replace(/ł/g, "l");
    if (value.normalize) {
      value = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    }
    return value.replace(/[^a-z0-9]+/g, " ").trim();
  }

  // Light stemmer so "tests", "testing", "tested" and "test" all collapse.
  function stem(word) {
    var w = word;
    if (w.length > 4 && /ing$/.test(w)) {
      w = w.slice(0, -3);
    } else if (w.length > 4 && /ed$/.test(w)) {
      w = w.slice(0, -2);
    } else if (w.length > 4 && /es$/.test(w)) {
      w = w.slice(0, -2);
    } else if (w.length > 3 && /s$/.test(w) && !/ss$/.test(w)) {
      w = w.slice(0, -1);
    }
    if (w.length > 4 && /e$/.test(w)) {
      w = w.slice(0, -1);
    }
    return w;
  }

  function tokenize(text) {
    var normalized = normalizeText(text);
    if (!normalized) {
      return [];
    }
    return normalized.split(" ").map(stem).filter(Boolean);
  }

  var compiledKnowledge = null;

  function compileKnowledge() {
    if (compiledKnowledge) {
      return compiledKnowledge;
    }
    compiledKnowledge = KNOWLEDGE.map(function (entry) {
      var compiled = [];
      entry.keywords.forEach(function (pair) {
        var keyword = pair[0];
        var weight = pair[1];
        if (!keyword || !(weight > 0)) {
          return;
        }
        var tokens = tokenize(keyword);
        if (tokens.length) {
          compiled.push({ tokens: tokens, weight: weight });
        }
      });
      return { entry: entry, keywords: compiled };
    });
    return compiledKnowledge;
  }

  function containsSequence(haystack, needle) {
    if (!needle.length || needle.length > haystack.length) {
      return false;
    }
    for (var i = 0; i <= haystack.length - needle.length; i++) {
      var matched = true;
      for (var j = 0; j < needle.length; j++) {
        if (haystack[i + j] !== needle[j]) {
          matched = false;
          break;
        }
      }
      if (matched) {
        return true;
      }
    }
    return false;
  }

  function findDemoAnswer(message) {
    var tokens = tokenize(message);
    var best = null;
    var bestScore = 0;

    compileKnowledge().forEach(function (item) {
      var score = 0;
      item.keywords.forEach(function (kw) {
        if (containsSequence(tokens, kw.tokens)) {
          score += kw.weight;
        }
      });
      if (score > bestScore + 1e-9) {
        bestScore = score;
        best = item.entry;
      }
    });

    if (!best || bestScore < 1) {
      return { answer: FALLBACK_ANSWER, sources: [] };
    }
    return { answer: best.answer, sources: best.sources || [] };
  }

  /* ========================================================================
     Transports — local preview or live RAG backend
     ======================================================================== */

  function buildDemoDelay() {
    var range = Array.isArray(AI_CONFIG.demoDelayMs)
      ? AI_CONFIG.demoDelayMs
      : [450, 850];
    var min = Number(range[0]) || 0;
    var max = Number(range[1]) || min;
    return Math.round(min + Math.random() * Math.max(0, max - min));
  }

  function requestDemo(message) {
    return new Promise(function (resolve) {
      window.setTimeout(function () {
        var match = findDemoAnswer(message);
        resolve({ reply: match.answer, sources: match.sources });
      }, buildDemoDelay());
    });
  }

  // Resolve the endpoint used for the next request. A root-relative endpoint
  // (e.g. "/api/chat") only works over http(s); when index.html is opened
  // straight from disk (file://) we deliberately use the local preview.
  function getActiveEndpoint() {
    var endpoint = String(AI_CONFIG.endpoint || "").trim();
    if (!endpoint) {
      return "";
    }
    var isRootRelative = endpoint.charAt(0) === "/" && endpoint.charAt(1) !== "/";
    if (
      isRootRelative &&
      AI_CONFIG.previewOnFileProtocol !== false &&
      window.location &&
      window.location.protocol === "file:"
    ) {
      return "";
    }
    return endpoint;
  }

  function requestBackend(message, history, endpoint) {
    return new Promise(function (resolve, reject) {
      var controller =
        typeof AbortController === "function" ? new AbortController() : null;
      var timedOut = false;
      var timer = window.setTimeout(function () {
        timedOut = true;
        if (controller) {
          controller.abort();
        }
      }, AI_CONFIG.timeoutMs || 30000);

      var options = {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify({
          message: message,
          history: history.slice(-(AI_CONFIG.historyLimit || 8))
        })
      };
      if (controller) {
        options.signal = controller.signal;
      }

      fetch(endpoint, options)
        .then(function (response) {
          if (!response.ok) {
            return response
              .json()
              .catch(function () {
                return null;
              })
              .then(function (payload) {
                var error = new Error(
                  (payload && payload.error) ||
                    "Backend responded with HTTP " + response.status
                );
                error.status = response.status;
                error.code = payload && payload.code;
                throw error;
              });
          }
          return response.json();
        })
        .then(function (data) {
          var reply =
            data && typeof data.reply === "string" ? data.reply.trim() : "";
          if (!reply) {
            throw new Error("Backend returned an empty reply");
          }
          window.clearTimeout(timer);
          resolve({
            reply: reply,
            sources: data && Array.isArray(data.sources) ? data.sources : []
          });
        })
        .catch(function (error) {
          window.clearTimeout(timer);
          if (timedOut) {
            var timeoutError = new Error("The assistant took too long to respond.");
            timeoutError.code = "TIMEOUT";
            reject(timeoutError);
            return;
          }
          reject(error);
        });
    });
  }

  function failureMessageFor(error) {
    if (error && (error.code === "RATE_LIMITED" || error.status === 429)) {
      return "I'm getting a lot of questions right now. Please wait a moment and try again, or email Maciej directly at [mjaropraca@gmail.com](mailto:mjaropraca@gmail.com).";
    }
    return "I couldn't reach the assistant backend just now. Please try again in a moment, or email Maciej directly at [mjaropraca@gmail.com](mailto:mjaropraca@gmail.com).";
  }

  /* ========================================================================
     Chat UI controller
     ======================================================================== */

  function initChat() {
    var shell = document.getElementById("chat-shell");
    var log = document.getElementById("chat-log");
    var form = document.getElementById("chat-form");
    var input = document.getElementById("chat-input");
    var sendBtn = document.getElementById("chat-send");
    var chipsWrap = document.getElementById("chat-chips");
    var resetBtn = document.getElementById("chat-reset");
    var modeEl = document.getElementById("chat-mode");
    var modeLabel = document.getElementById("chat-mode-label");

    if (!shell || !log || !form || !input || !sendBtn) {
      return;
    }

    // Capture the server-rendered welcome message, then drop the <noscript>.
    Array.prototype.slice
      .call(log.querySelectorAll("noscript"))
      .forEach(function (node) {
        node.parentNode.removeChild(node);
      });
    var welcomeMarkup = log.innerHTML;
    var chips = chipsWrap
      ? Array.prototype.slice.call(chipsWrap.querySelectorAll(".chat-chip"))
      : [];

    var history = [];
    var pending = false;
    var requestSeq = 0;
    var typingEl = null;
    var isLive = false;

    function applyMode() {
      isLive = !!getActiveEndpoint();
      var mode = isLive ? "online" : "preview";
      shell.setAttribute("data-mode", mode);
      if (modeEl) {
        modeEl.setAttribute("data-mode", mode);
        modeEl.title = isLive
          ? "Connected to the RAG backend — answers are generated from Maciej's knowledge base."
          : "Preview mode — answers come from a small local knowledge file (the RAG backend is only reachable on the deployed site).";
      }
      if (modeLabel) {
        modeLabel.textContent = isLive ? "Online · RAG" : "Preview mode";
      }
    }

    function prefersReducedMotion() {
      return !!(
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      );
    }

    function scrollToBottom(smooth) {
      var top = log.scrollHeight;
      if (smooth && !prefersReducedMotion() && typeof log.scrollTo === "function") {
        try {
          log.scrollTo({ top: top, behavior: "smooth" });
          return;
        } catch (error) {
          /* fall through to instant scroll */
        }
      }
      log.scrollTop = top;
    }

    function updateSendState() {
      var hasText = input.value.trim().length > 0;
      sendBtn.disabled = pending || !hasText;
    }

    function setPending(next) {
      pending = !!next;
      shell.classList.toggle("is-pending", pending);
      log.setAttribute("aria-busy", pending ? "true" : "false");
      if (chipsWrap) {
        chipsWrap.classList.toggle("is-disabled", pending);
      }
      chips.forEach(function (chip) {
        chip.disabled = pending;
      });
      updateSendState();
    }

    function autoResize() {
      input.style.height = "auto";
      var maxHeight = 132;
      var next = Math.min(input.scrollHeight || 42, maxHeight);
      input.style.height = next + "px";
      updateSendState();
    }

    function createAvatar() {
      var avatar = document.createElement("div");
      avatar.className = "chat-msg-avatar";
      avatar.setAttribute("aria-hidden", "true");
      avatar.textContent = "MJ";
      return avatar;
    }

    function createSourceEl(source) {
      var label = "";
      var url = "";
      if (typeof source === "string") {
        label = source;
      } else if (source && typeof source === "object") {
        label = String(
          source.label || source.title || source.name || source.url || ""
        ).trim();
        url = String(source.url || source.href || "").trim();
      }
      if (!label) {
        return null;
      }
      if (label.length > 90) {
        label = label.slice(0, 87) + "...";
      }

      var useLink = !!url && isSafeUrl(url);
      var el = document.createElement(useLink ? "a" : "span");
      el.className = "chat-source";
      if (useLink) {
        el.setAttribute("href", url);
        if (/^https?:\/\//i.test(url)) {
          el.setAttribute("target", "_blank");
          el.setAttribute("rel", "noopener noreferrer");
        }
      }
      var icon = document.createElement("span");
      icon.className = useLink ? "icon-external-link" : "icon-description";
      icon.setAttribute("aria-hidden", "true");
      el.appendChild(icon);
      el.appendChild(document.createTextNode(label));
      return el;
    }

    function appendMessage(options) {
      var role = options.role === "user" ? "user" : "assistant";
      var msg = document.createElement("div");
      msg.className =
        "chat-msg chat-msg-" +
        role +
        (options.extraClass ? " " + options.extraClass : "");

      if (role === "assistant") {
        msg.appendChild(createAvatar());
      }

      var col = document.createElement("div");
      col.className = "chat-msg-col";

      var bubble = document.createElement("div");
      bubble.className = "chat-bubble";
      if (role === "user") {
        // User text is always rendered literally (CSS keeps line breaks).
        bubble.textContent = String(options.text == null ? "" : options.text);
      } else if (options.html) {
        bubble.innerHTML = options.html;
      }
      col.appendChild(bubble);

      if (role === "assistant" && options.showDemoTag) {
        var meta = document.createElement("div");
        meta.className = "chat-msg-meta";
        var tag = document.createElement("span");
        tag.className = "chat-tag-demo";
        tag.textContent = "Preview · local knowledge";
        meta.appendChild(tag);
        col.appendChild(meta);
      }

      if (
        role === "assistant" &&
        Array.isArray(options.sources) &&
        options.sources.length
      ) {
        var sourcesWrap = document.createElement("div");
        sourcesWrap.className = "chat-sources";
        options.sources.slice(0, 4).forEach(function (source) {
          var node = createSourceEl(source);
          if (node) {
            sourcesWrap.appendChild(node);
          }
        });
        if (sourcesWrap.childNodes.length) {
          col.appendChild(sourcesWrap);
        }
      }

      msg.appendChild(col);
      log.appendChild(msg);
      return msg;
    }

    function removeTyping() {
      if (typingEl && typingEl.parentNode) {
        typingEl.parentNode.removeChild(typingEl);
      }
      typingEl = null;
    }

    function showTyping() {
      removeTyping();
      var msg = document.createElement("div");
      msg.className = "chat-msg chat-msg-assistant chat-typing";
      msg.appendChild(createAvatar());

      var col = document.createElement("div");
      col.className = "chat-msg-col";

      var bubble = document.createElement("div");
      bubble.className = "chat-bubble";
      for (var i = 0; i < 3; i++) {
        var dot = document.createElement("span");
        dot.className = "chat-typing-dot";
        dot.setAttribute("aria-hidden", "true");
        bubble.appendChild(dot);
      }
      var sr = document.createElement("span");
      sr.className = "sr-only";
      sr.textContent = "Assistant is typing…";
      bubble.appendChild(sr);

      col.appendChild(bubble);
      msg.appendChild(col);
      log.appendChild(msg);
      typingEl = msg;
      scrollToBottom();
    }

    function sendMessage(rawText) {
      var message = String(rawText == null ? "" : rawText)
        .trim()
        .slice(0, 500);
      if (!message || pending) {
        return;
      }

      var token = ++requestSeq;
      appendMessage({ role: "user", text: message });
      scrollToBottom();
      setPending(true);
      showTyping();

      var historyForRequest = history.slice();
      // Read the endpoint at send time so AI_CONFIG.endpoint can be toggled
      // at runtime (e.g. from the console: AI_CONFIG.endpoint = "").
      var activeEndpoint = getActiveEndpoint();
      var live = !!activeEndpoint;
      isLive = live;
      applyMode();
      var transport = live
        ? requestBackend(message, historyForRequest, activeEndpoint)
        : requestDemo(message);

      transport
        .then(function (result) {
          if (token !== requestSeq) {
            return;
          }
          removeTyping();
          var reply =
            result && typeof result.reply === "string" ? result.reply : "";

          appendMessage({
            role: "assistant",
            html: renderMarkdown(reply),
            sources:
              result && Array.isArray(result.sources) ? result.sources : [],
            showDemoTag: !live
          });

          history.push({ role: "user", content: message });
          history.push({ role: "assistant", content: reply });
          var maxStored = (AI_CONFIG.historyLimit || 8) * 2;
          if (history.length > maxStored) {
            history = history.slice(-maxStored);
          }

          setPending(false);
          scrollToBottom(true);
        })
        .catch(function (error) {
          if (token !== requestSeq) {
            return;
          }
          removeTyping();
          appendMessage({
            role: "assistant",
            html: renderMarkdown(failureMessageFor(error))
          });
          setPending(false);
          scrollToBottom(true);
        });
    }

    function resetConversation(focusInput) {
      requestSeq++;
      removeTyping();
      log.innerHTML = welcomeMarkup;
      history = [];
      setPending(false);
      input.value = "";
      input.style.height = "";
      autoResize();
      scrollToBottom();

      if (resetBtn) {
        resetBtn.classList.remove("is-spinning");
        // Restart the spin animation.
        void resetBtn.offsetWidth;
        resetBtn.classList.add("is-spinning");
      }
      if (focusInput) {
        input.focus();
      }
    }

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      if (pending) {
        return;
      }
      if (!input.value.trim()) {
        return;
      }
      var value = input.value;
      input.value = "";
      autoResize();
      sendMessage(value);
    });

    input.addEventListener("input", autoResize);

    input.addEventListener("keydown", function (event) {
      var isEnter = event.key === "Enter" || event.keyCode === 13;
      if (!isEnter) {
        return;
      }
      if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      if (event.isComposing || event.keyCode === 229) {
        return;
      }
      event.preventDefault();
      if (pending || !input.value.trim()) {
        return;
      }
      if (typeof form.requestSubmit === "function") {
        form.requestSubmit();
      } else {
        var value = input.value;
        input.value = "";
        autoResize();
        sendMessage(value);
      }
    });

    chips.forEach(function (chip) {
      chip.addEventListener("click", function () {
        if (pending) {
          return;
        }
        var question =
          chip.getAttribute("data-question") || chip.textContent || "";
        sendMessage(question);
      });
    });

    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        resetConversation(false);
      });
    }

    applyMode();
    autoResize();
    log.setAttribute("aria-busy", "false");

    // Expose controls for integration tests / console debugging.
    if (window.PortfolioChat) {
      window.PortfolioChat.refreshMode = applyMode;
      window.PortfolioChat.reset = function () {
        resetConversation(false);
      };
    }
  }

  // Allow integrators to override settings before this script runs.
  if (window.AI_CONFIG && typeof window.AI_CONFIG === "object") {
    Object.keys(window.AI_CONFIG).forEach(function (key) {
      AI_CONFIG[key] = window.AI_CONFIG[key];
    });
  }
  window.AI_CONFIG = AI_CONFIG;

  // Small surface for debugging and future backend integration tests.
  window.PortfolioChat = {
    config: AI_CONFIG,
    findDemoAnswer: findDemoAnswer,
    renderMarkdown: renderMarkdown
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initChat);
  } else {
    initChat();
  }
})(window, document);
