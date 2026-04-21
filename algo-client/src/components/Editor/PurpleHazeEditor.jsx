import React, { useState, useEffect, useRef } from "react";
import {
  Zap,
  MessageSquare,
  Eye,
  CodeXml,
  Play,
  SquareTerminal,
  Home,
  ChevronDown,
  Loader2,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import Editor from "@monaco-editor/react";
import CodeFlowChartViewer from "../FlowChartViewer/CodeFlowChartViewer";
import ExecutionVisualizerModal from "../Tracer/ExecutionVisualizerModal.jsx";
import { runPythonTracer } from "../Tracer/pythonTracer.js";
import { runJavaTracer } from "../Tracer/javaTracer.js";
import { runCTracer } from "../Tracer/cTracer.js";
import { executeC, setCOutputCallback, setCInputHandler } from "./cExecutor.js";
import { executeJava, setJavaOutputCallback, setJavaInputResolver } from "./javaExecutor.js";

const LANGUAGES = [
  { id: "python", name: "Python", monacoLang: "python", color: "#3572A5" },
  { id: "c", name: "C", monacoLang: "c", color: "#555555" },
  { id: "java", name: "Java", monacoLang: "java", color: "#B07219" },
];

const DEFAULT_CODE = {
  python: `# Python Algorithm Workspace
goodName = "World"
print("Hello, " + goodName)
`,
  c: `// C Algorithm - Click pi button to trace!
int main() {
    int x = 10;
    int y = 20;
    return 0;
}
`,
  java: `// Java Algorithm - Click pi button to trace!
public class Main {
    public static void main(String[] args) {
        int x = 10;
        int y = 20;
    }
}
`,
};
// Purple Haze Theme Configuration for Monaco
const PURPLE_HAZE_THEME = {
  base: "vs-dark",
  inherit: true,
  rules: [
    { token: "comment", foreground: "6b5a8e", fontStyle: "italic" },
    { token: "string", foreground: "a5f3fc" },
    { token: "keyword", foreground: "d8b4fe", fontStyle: "bold" },
    { token: "number", foreground: "fca5a5" },
    { token: "operator", foreground: "94a3b8" },
    { token: "delimiter", foreground: "94a3b8" },
    { token: "function", foreground: "818cf8" },
    { token: "class", foreground: "f0abfc" },
    { token: "variable", foreground: "e2e8f0" },
    { token: "type", foreground: "f0abfc" },
    { token: "decorator", foreground: "fbbf24" },
    { token: "tag", foreground: "f0abfc" },
  ],
  colors: {
    "editor.background": "#050309",
    "editor.foreground": "#e2e8f0",
    "editor.lineHighlightBackground": "#1e162920",
    "editor.selectionBackground": "#a855f7",
    "editorCursor.foreground": "#d8b4fe",
    "editorLineNumber.foreground": "#4c3f6d",
    "editorLineNumber.activeForeground": "#a855f7",
    "editor.lineHighlightBorder": "#00000000",
    "editorGutter.background": "#0f0a19",
    "scrollbar.shadow": "#00000000",
    "editorOverviewRuler.border": "#00000000",
  },
};

const DEFAULT_PYTHON_CODE = `# Python Algorithm Workspace - Interactive Mode
# Try using input() - it works just like an online compiler!
goodName = input("Enter your name:")
print(f"Welcome to AlgoFlow, {goodName}")
`;

export default function PurpleHazeEditor({
  onToggleChat,
  isChatOpen,
  onCodeChange,
}) {
  const navigate = useNavigate();

  const [isMobile, setIsMobile] = useState(false);
  const [serverStatus, setServerStatus] = useState("checking");
  const [serverMessage, setServerMessage] = useState("Checking server...");

  const [language, setLanguage] = useState(() => {
    const savedLang = localStorage.getItem("algoflow_language");
    return savedLang && LANGUAGES.find(l => l.id === savedLang) ? savedLang : "python";
  });

  const [code, setCode] = useState(() => {
    const savedCode = localStorage.getItem("algoflow_code");
    const savedLang = localStorage.getItem("algoflow_language") || "python";
    if (savedCode && savedLang === language) {
      return savedCode;
    }
    return DEFAULT_CODE[language];
  });

  const [isLoaded, setIsLoaded] = useState(false);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [showVisualizer, setShowVisualizer] = useState(false);
  const [flowchartData, setFlowchartData] = useState(() => {
    const cached = localStorage.getItem("algoflow_flowchart_data");
    return cached ? JSON.parse(cached) : null;
  });
  const [isGenerating, setIsGenerating] = useState(false);
  const [lastVisualizedCode, setLastVisualizedCode] = useState(() => {
    return localStorage.getItem("algoflow_last_visualized_code") || "";
  });
  const [outputPanelOpen, setOutputPanelOpen] = useState(false);
  const outputPanelHeight = 250;
  const [output, setOutput] = useState(() => {
    const savedOutput = sessionStorage.getItem("algoflow_output");
    return savedOutput ? JSON.parse(savedOutput) : [];
  });
  const [isRunning, setIsRunning] = useState(false);
  const [pyodideReady, setPyodideReady] = useState(false);
  const [waitingForInput, setWaitingForInput] = useState(false);
  const [inputValue, setInputValue] = useState("");

  const editorRef = useRef(null);
  const monacoRef = useRef(null);
  const pyodideRef = useRef(null);
  const inputResolverRef = useRef(null);
  const inputFieldRef = useRef(null);

  // ── Step Tracer state ─────────────────────────────────────────────────────
  const [showTracer, setShowTracer] = useState(false);
  const [tracerSteps, setTracerSteps] = useState([]);
  const [tracerVarMeta, setTracerVarMeta] = useState({});
  const [isTracing, setIsTracing] = useState(false);
  const [tracerInput, setTracerInput] = useState("");
  const [showTracerInputModal, setShowTracerInputModal] = useState(false);
  const [tracerOptions, setTracerOptions] = useState({
    showPrimitivesAsObjects: false,
    show2DArrays: true,
    showExitedFrames: false,
    nestObjects: false,
    textLabelsForPointers: false,
    startStep: 'error',
  });

  // Save code to localStorage whenever it changes
  useEffect(() => {
    localStorage.setItem("algoflow_code", code);
    localStorage.setItem("algoflow_language", language);
    if (onCodeChange) {
      onCodeChange(code);
    }
  }, [code, language, onCodeChange]);

  // Save output to sessionStorage whenever it changes
  useEffect(() => {
    sessionStorage.setItem("algoflow_output", JSON.stringify(output));
  }, [output]);

  // Clear sessionStorage on page unload
  useEffect(() => {
    const handleBeforeUnload = () => {
      sessionStorage.removeItem("algoflow_output");
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setIsLoaded(true), 800);
    return () => clearTimeout(timer);
  }, []);

  // Mobile detection
  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 1024);
    };

    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  // Server health check
  useEffect(() => {
    const checkServerHealth = async () => {
      const API_URL = import.meta.env.VITE_API_URL;
      const maxAttempts = 12;
      let attempt = 0;

      const ping = async () => {
        attempt++;

        try {
          const response = await fetch(`${API_URL}/api/health`, {
            method: "GET",
            headers: { "Content-Type": "application/json" },
          });

          if (response.ok) {
            setServerStatus("ready");
            setServerMessage("Server ready");
            return true;
          }
        } catch (error) {
          console.log(`Health check attempt ${attempt} failed:`, error.message);
        }

        // Update status message based on elapsed time
        if (attempt <= 5) {
          setServerMessage("Starting server...");
        } else if (attempt <= 10) {
          setServerMessage("Server warming up (~30s)...");
        } else {
          setServerMessage("Almost ready...");
        }

        // Retry logic
        if (attempt < maxAttempts) {
          const delay = attempt <= 5 ? 3000 : 5000;
          setTimeout(ping, delay);
        } else {
          setServerStatus("error");
          setServerMessage("Server unavailable");
        }
      };

      ping();
    };

    checkServerHealth();
  }, []);

  // Initialize all runtimes
  useEffect(() => {
    const loadPyodide = async () => {
      try {
        if (window.loadPyodide) {
          setOutput((prev) => [
            ...prev,
            { type: "info", content: "Loading Python environment..." },
          ]);
          const pyodide = await window.loadPyodide({
            indexURL: "https://cdn.jsdelivr.net/pyodide/v0.24.1/full/",
          });

          pyodideRef.current = pyodide;
          setPyodideReady(true);
          setOutput((prev) => [
            ...prev,
            {
              type: "success",
              content: "Python environment ready! Interactive mode enabled.",
            },
          ]);
        }
      } catch (error) {
        setOutput((prev) => [
          ...prev,
          { type: "error", content: `Failed to load Python: ${error.message}` },
        ]);
      }
    };

    const loadCheerpJ = async () => {
      try {
        if (!window.cheerpjRun) {
          const script = document.createElement("script");
          script.src = "https://cdn.jsdelivr.net/npm/cheerpj@3/cheerpj.js";
          script.type = "module";
          document.head.appendChild(script);
          
          await new Promise((resolve, reject) => {
            script.onload = resolve;
            script.onerror = reject;
          });
        }
        
        if (window.cheerpjInit) {
          await window.cheerpjInit({ showExceptions: false });
        }
        
        setOutput((prev) => [
          ...prev,
          { type: "success", content: "Java environment ready! Interactive mode enabled." },
        ]);
      } catch (error) {
        console.log("CheerpJ loading (will retry when needed):", error.message);
      }
    };

    loadPyodide();
    loadCheerpJ();
  }, []);

  const handleEditorDidMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;

    // Define and apply the custom theme
    monaco.editor.defineTheme("purple-haze", PURPLE_HAZE_THEME);
    monaco.editor.setTheme("purple-haze");

    // Track cursor position
    editor.onDidChangeCursorPosition((e) => {
      setCursorPos({
        line: e.position.lineNumber,
        col: e.position.column,
      });
    });
  };

  const handleRun = async () => {
    if (!code.trim()) {
      setOutput([{ type: "error", content: "No code to run!" }]);
      setOutputPanelOpen(true);
      return;
    }

    setIsRunning(true);
    setOutput([]);
    setWaitingForInput(false);

    if (!outputPanelOpen) {
      setOutputPanelOpen(true);
    }

    switch (language) {
      case "python":
        await runPython();
        break;
      case "c":
        await runC();
        break;
      case "java":
        await runJava();
        break;
      default:
        setOutput([{ type: "error", content: "Unsupported language" }]);
        setIsRunning(false);
    }
  };

  const outputCallback = (text, type = "stdout") => {
    setOutput((prev) => {
      const lastItem = prev[prev.length - 1];
      if (lastItem && lastItem.type === type) {
        return [
          ...prev.slice(0, -1),
          { ...lastItem, content: lastItem.content + text },
        ];
      }
      return [...prev, { type, content: text }];
    });
  };

  const runPython = async () => {
    if (!pyodideReady) {
      setOutput([{ type: "error", content: "Python environment is still loading. Please wait..." }]);
      setIsRunning(false);
      return;
    }

    try {
      const pyodide = pyodideRef.current;

      pyodide.globals.set("stdout_callback", (text) => outputCallback(text, "stdout"));
      pyodide.globals.set("stderr_callback", (text) => outputCallback(text, "stderr"));

      const inputHandler = (prompt) => {
        return new Promise((resolve) => {
          if (prompt) {
            outputCallback(prompt, "stdout");
          }
          setWaitingForInput(true);
          inputResolverRef.current = resolve;
          setTimeout(() => {
            if (inputFieldRef.current) {
              inputFieldRef.current.focus();
            }
          }, 100);
        });
      };

      pyodide.globals.set("js_input", inputHandler);

      await pyodide.runPythonAsync(`
import sys
from io import StringIO
import builtins
import ast

class InteractiveOutput:
    def __init__(self, callback):
        self.callback = callback
        self.buffer = ""

    def write(self, text):
        self.buffer += text
        self.callback(text)
        return len(text)

    def flush(self):
        pass

sys.stdout = InteractiveOutput(stdout_callback)
sys.stderr = InteractiveOutput(stderr_callback)

_original_input = builtins.input

async def _async_input_wrapper(prompt=""):
    result = await js_input(prompt)
    return result

builtins.input = _async_input_wrapper

class InputAwaiter(ast.NodeTransformer):
    def visit_Call(self, node):
        self.generic_visit(node)
        if isinstance(node.func, ast.Name) and node.func.id == 'input':
            return ast.Await(value=node)
        return node

def transform_input_calls(code_str):
    try:
        tree = ast.parse(code_str)
        transformer = InputAwaiter()
        new_tree = transformer.visit(tree)
        ast.fix_missing_locations(new_tree)
        return ast.unparse(new_tree)
    except Exception as e:
        return code_str
      `);

      const transformedCode = await pyodide.runPythonAsync(
        `transform_input_calls(${JSON.stringify(code)})`,
      );

      const wrappedCode = `
import builtins

async def __main__():
${transformedCode
  .split("\n")
  .map((line) => "    " + line)
  .join("\n")}

await __main__()
`;

      await pyodide.runPythonAsync(wrappedCode);

      setOutput((prev) => {
        if (prev.length === 0) {
          return [{ type: "success", content: "Code executed successfully (no output)" }];
        }
        return prev;
      });
    } catch (error) {
      setOutput((prev) => [...prev, { type: "error", content: error.message }]);
    } finally {
      setIsRunning(false);
      setWaitingForInput(false);
    }
  };

  const runC = async () => {
    setOutput([{ type: "info", content: "Compiling C code..." }]);
    
    try {
      setCOutputCallback((text, type) => outputCallback(text, type));
      
      const inputHandler = (prompt) => {
        return new Promise((resolve) => {
          if (prompt) {
            outputCallback(prompt, "stdout");
          }
          setWaitingForInput(true);
          inputResolverRef.current = (value) => {
            resolve(value);
          };
          setTimeout(() => {
            if (inputFieldRef.current) {
              inputFieldRef.current.focus();
            }
          }, 100);
        });
      };

      setCInputHandler(inputHandler);

      await executeC(code, inputHandler);

      setOutput((prev) => {
        if (prev.length === 0 || (prev.length === 1 && prev[0].type === "info")) {
          return [{ type: "success", content: "Code executed successfully (no output)" }];
        }
        return prev;
      });
    } catch (error) {
      setOutput((prev) => [...prev, { type: "error", content: `C execution error: ${error.message}` }]);
    } finally {
      setIsRunning(false);
      setWaitingForInput(false);
    }
  };

  const runJava = async () => {
    setOutput([{ type: "info", content: "Initializing Java runtime..." }]);

    try {
      setJavaOutputCallback((text, type) => outputCallback(text, type));

      const inputHandler = (prompt) => {
        return new Promise((resolve) => {
          if (prompt) {
            outputCallback(prompt, "stdout");
          }
          setWaitingForInput(true);
          inputResolverRef.current = (value) => {
            resolve(value);
          };
          setTimeout(() => {
            if (inputFieldRef.current) {
              inputFieldRef.current.focus();
            }
          }, 100);
        });
      };

      setJavaInputResolver(inputHandler);

      await executeJava(code, inputHandler);

      setOutput((prev) => {
        if (prev.length === 0 || (prev.length === 1 && prev[0].type === "info")) {
          return [{ type: "success", content: "Code executed successfully (no output)" }];
        }
        return prev;
      });
    } catch (error) {
      setOutput((prev) => [...prev, { type: "error", content: `Java execution error: ${error.message}` }]);
    } finally {
      setIsRunning(false);
      setWaitingForInput(false);
    }
  };

  const handleInputSubmit = (e) => {
    e.preventDefault();
    if (inputResolverRef.current && inputValue !== null) {
      // Add user input to output
      setOutput((prev) => [...prev, { type: "input", content: inputValue }]);

      // Resolve the promise with the input
      inputResolverRef.current(inputValue + "\n");
      inputResolverRef.current = null;

      // Reset state
      setInputValue("");
      setWaitingForInput(false);
    }
  };

  const handleVisualize = async () => {
    if (!code.trim()) {
      alert("Please write some code first!");
      return;
    }

    const cacheKey = `algoflow_flowchart_${language}`;
    const cacheCodeKey = `algoflow_last_visualized_code_${language}`;

    if (code === localStorage.getItem(cacheCodeKey)) {
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        console.log("Using cached flowchart data (code unchanged)");
        setFlowchartData(JSON.parse(cached));
        setShowVisualizer(true);
        return;
      }
    }

    console.log("Code changed - generating new flowchart...");
    setIsGenerating(true);
    setShowVisualizer(true);

    try {
      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/api/generate`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ code, language }),
        },
      );

      if (!response.ok) {
        throw new Error("Failed to generate flowchart");
      }

      const data = await response.json();
      setFlowchartData(data);

      localStorage.setItem(cacheKey, JSON.stringify(data));
      localStorage.setItem(cacheCodeKey, code);
      setLastVisualizedCode(code);
    } catch (error) {
      console.error("Error generating flowchart:", error);
      alert(
        "Failed to generate flowchart. Make sure the backend server is running on port 4000.",
      );
      setShowVisualizer(false);
    } finally {
      setIsGenerating(false);
    }
  };

  // ── Step Tracer handler ───────────────────────────────────────────────────
  const handleTrace = async (customOptions = null) => {
    if (!code.trim()) {
      alert("Please write some code first!");
      return;
    }
    if (isRunning) {
      alert("Please wait for the current run to finish before tracing.");
      return;
    }

    const opts = customOptions || tracerOptions;
    if (customOptions) setTracerOptions(customOptions);

    // Check if code has input() or scanf and collect inputs
    const needsInput = code.includes('input(') || code.includes('scanf(') || code.includes('Scanner');
    const inputList = [];
    if (needsInput && tracerInput.trim()) {
      inputList.push(...tracerInput.trim().split('\n').filter(line => line.trim()));
    }

    setIsTracing(true);
    try {
      let steps, varMeta;

      switch (language) {
        case "python":
          if (!pyodideReady || !pyodideRef.current) {
            throw new Error("Python environment is still loading. Please wait.");
          }
          ({ steps, varMeta } = await runPythonTracer(pyodideRef.current, code, inputList, opts));
          break;
        case "java":
          ({ steps, varMeta } = await runJavaTracer(code, inputList, opts));
          break;
        case "c":
          ({ steps, varMeta } = await runCTracer(code, inputList, opts));
          break;
        default:
          throw new Error("Unsupported language for tracing");
      }

      setTracerSteps(steps);
      setTracerVarMeta(varMeta);
      setShowTracer(true);
    } catch (err) {
      console.error("Step Tracer error:", err);
      alert("Failed to trace code: " + (err?.message ?? String(err)));
    } finally {
      setIsTracing(false);
    }
  };

  const handleTracerInputSubmit = (value) => {
    const normalized = String(value ?? "").trim();
    if (!normalized) return;
    
    setTracerInput((prev) => {
      const next = prev ? `${prev}\n${normalized}` : normalized;
      // We need to trigger re-trace. Since handleTrace uses tracerInput state,
      // we use a timeout to ensure state is updated or we pass the value.
      setTimeout(() => {
        handleTrace();
      }, 50);
      return next;
    });
  };

  // Mobile Warning Screen
  if (isMobile) {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          height: "100vh",
          width: "100%",
          backgroundColor: "#050309",
          padding: "20px",
          textAlign: "center",
          fontFamily: "monospace",
        }}
      >
        <CodeXml size={64} color="#a855f7" style={{ marginBottom: "24px" }} />
        <h1
          style={{
            fontSize: "24px",
            fontWeight: 700,
            color: "#e2e8f0",
            marginBottom: "16px",
            letterSpacing: "0.05em",
          }}
        >
          ALGOFLOW EDITOR
        </h1>
        <p
          style={{
            fontSize: "16px",
            color: "#94a3b8",
            marginBottom: "12px",
            lineHeight: "1.6",
            maxWidth: "400px",
          }}
        >
          Please use a laptop or desktop computer to access the AlgoFlow Editor.
        </p>
        <p
          style={{
            fontSize: "14px",
            color: "#64748b",
            lineHeight: "1.6",
            maxWidth: "400px",
          }}
        >
          Our code editor and visualization tools are optimized for larger
          screens to provide you with the best development experience.
        </p>
        <div
          style={{
            marginTop: "32px",
            padding: "12px 24px",
            borderRadius: "8px",
            border: "1px solid rgba(168,85,247,0.3)",
            backgroundColor: "rgba(168,85,247,0.1)",
            fontSize: "13px",
            color: "#a855f7",
          }}
        >
          Minimum screen width: 1024px
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        width: "100%",
        overflow: "hidden",
        backgroundColor: "#050309",
        fontFamily: "monospace",
        fontSize: "14px",
        margin: 0,
        padding: 0,
      }}
    >
      {/* --- Header --- */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          height: "48px",
          borderBottom: "1px solid rgba(255,255,255,0.05)",
          backgroundColor: "#0a0612",
          padding: "0 20px",
          flexShrink: 0,
        }}
      >
        {/* Left side - Logo/Title */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "12px",
          }}
        >
          <button
            onClick={() => navigate("/")}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "8px",
              borderRadius: "8px",
              border: "1px solid rgba(168,85,247,0.3)",
              backgroundColor: "rgba(168,85,247,0.15)",
              color: "#e9d5ff",
              cursor: "pointer",
              transition: "all 0.2s",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = "rgba(168,85,247,0.3)";
              e.currentTarget.style.borderColor = "rgba(168,85,247,0.5)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = "rgba(168,85,247,0.15)";
              e.currentTarget.style.borderColor = "rgba(168,85,247,0.3)";
            }}
            title="Back to Home"
          >
            <Home size={18} />
          </button>
          <CodeXml
            size={20}
            color="#a855f7"
            // style={{
            //   filter: 'drop-shadow(0 0 8px #a855f7)'
            // }}
          />
          <span
            style={{
              fontSize: "14px",
              fontWeight: 600,
              color: "#e2e8f0",
              letterSpacing: "0.05em",
            }}
          >
            ALGOFLOW EDITOR
          </span>
          <div style={{ position: "relative" }}>
            <select
              value={language}
              onChange={(e) => {
                const newLang = e.target.value;
                const langInfo = LANGUAGES.find(l => l.id === newLang);
                if (langInfo) {
                  setLanguage(newLang);
                  const savedCode = localStorage.getItem("algoflow_code");
                  const savedLang = localStorage.getItem("algoflow_language");
                  if (savedCode && savedLang === newLang) {
                    setCode(savedCode);
                  } else {
                    setCode(DEFAULT_CODE[newLang]);
                  }
                }
              }}
              style={{
                fontSize: "11px",
                color: "#e2e8f0",
                padding: "4px 24px 4px 8px",
                backgroundColor: "rgba(96,165,250,0.15)",
                borderRadius: "4px",
                border: "1px solid rgba(96,165,250,0.3)",
                cursor: "pointer",
                fontFamily: "monospace",
                fontWeight: 600,
                appearance: "none",
                outline: "none",
              }}
            >
              {LANGUAGES.map((lang) => (
                <option key={lang.id} value={lang.id} style={{ background: "#0a0612" }}>
                  {lang.name}
                </option>
              ))}
            </select>
            <ChevronDown
              size={12}
              color="#94a3b8"
              style={{
                position: "absolute",
                right: "6px",
                top: "50%",
                transform: "translateY(-50%)",
                pointerEvents: "none",
              }}
            />
          </div>
          {/* Server Status Indicator */}
          {serverStatus !== "ready" && (
            <span
              style={{
                fontSize: "11px",
                color: serverStatus === "error" ? "#fca5a5" : "#fbbf24",
                padding: "4px 8px",
                backgroundColor:
                  serverStatus === "error"
                    ? "rgba(239,68,68,0.15)"
                    : "rgba(251,191,36,0.15)",
                borderRadius: "4px",
                border:
                  serverStatus === "error"
                    ? "1px solid rgba(239,68,68,0.3)"
                    : "1px solid rgba(251,191,36,0.3)",
                display: "flex",
                alignItems: "center",
                gap: "6px",
              }}
              title={serverMessage}
            >
              {serverStatus === "checking" && (
                <div
                  style={{
                    width: "8px",
                    height: "8px",
                    border: "2px solid rgba(251,191,36,0.3)",
                    borderTopColor: "#fbbf24",
                    borderRadius: "50%",
                    animation: "spin 0.8s linear infinite",
                  }}
                />
              )}
              {serverMessage}
            </span>
          )}
        </div>

        {/* Right side - Run Button */}
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <button
            onClick={handleRun}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              padding: "8px 16px",
              borderRadius: "8px",
              border: "1px solid rgba(168,85,247,0.3)",
              backgroundColor: "rgba(168,85,247,0.15)",
              color: "#e9d5ff",
              fontSize: "13px",
              fontWeight: 600,
              cursor: "pointer",
              transition: "all 0.2s",
              fontFamily: "monospace",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = "rgba(168,85,247,0.25)";
              e.currentTarget.style.borderColor = "rgba(168,85,247,0.5)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = "rgba(168,85,247,0.15)";
              e.currentTarget.style.borderColor = "rgba(168,85,247,0.3)";
            }}
          >
            <Play size={14} />
            Run Code
          </button>

          <button
            onClick={handleVisualize}
            disabled={isGenerating || serverStatus !== "ready"}
            title={serverStatus !== "ready" ? "Server is loading..." : ""}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              padding: "8px 16px",
              borderRadius: "8px",
              border: "1px solid rgba(168,85,247,0.3)",
              backgroundColor: showVisualizer
                ? "rgba(168,85,247,0.25)"
                : "rgba(168,85,247,0.15)",
              color: serverStatus !== "ready" ? "#64748b" : "#e9d5ff",
              fontSize: "13px",
              fontWeight: 600,
              cursor: serverStatus !== "ready" ? "not-allowed" : "pointer",
              transition: "all 0.2s",
              fontFamily: "monospace",
              opacity: serverStatus !== "ready" ? 0.5 : 1,
            }}
            onMouseEnter={(e) => {
              if (serverStatus === "ready") {
                e.currentTarget.style.backgroundColor = "rgba(168,85,247,0.3)";
                e.currentTarget.style.borderColor = "rgba(168,85,247,0.5)";
              }
            }}
            onMouseLeave={(e) => {
              if (serverStatus === "ready") {
                e.currentTarget.style.backgroundColor = showVisualizer
                  ? "rgba(168,85,247,0.25)"
                  : "rgba(168,85,247,0.15)";
                e.currentTarget.style.borderColor = "rgba(168,85,247,0.3)";
              }
            }}
          >
            <Eye size={14} />
            {isGenerating
              ? "Generating..."
              : serverStatus !== "ready"
                ? "Server Loading..."
                : "Visualize"}
          </button>

          {/* ── π-tracer input field ──────────────────────────────────────── */}
          {code.includes('input(') || code.includes('scanf') || code.includes('Scanner') ? (
            <input
              type="text"
              value={tracerInput}
              onChange={(e) => setTracerInput(e.target.value)}
              placeholder="Inputs (comma or line-separated)"
              style={{
                padding: "6px 10px",
                fontSize: "11px",
                width: "180px",
                backgroundColor: "rgba(96,165,250,0.1)",
                border: "1px solid rgba(96,165,250,0.3)",
                borderRadius: "6px",
                color: "#93c5fd",
                fontFamily: "monospace",
                outline: "none",
              }}
            />
          ) : null}

          {/* ── π-tracer button ──────────────────────────────────────── */}
          <button
            onClick={handleTrace}
            disabled={isTracing || isRunning}
            title="Trace code step-by-step"
            style={{
              display: "flex",
              alignItems: "center",
              gap: "7px",
              padding: "8px 16px",
              borderRadius: "8px",
              border: `1px solid ${showTracer ? "rgba(52,211,153,0.55)" : "rgba(52,211,153,0.3)"}`,
              backgroundColor: showTracer
                ? "rgba(52,211,153,0.25)"
                : isTracing
                  ? "rgba(52,211,153,0.2)"
                  : "rgba(52,211,153,0.1)",
              color: isRunning ? "#64748b" : "#6ee7b7",
              fontSize: "13px",
              fontWeight: 600,
              cursor:
                isTracing || isRunning
                  ? "not-allowed"
                  : "pointer",
              transition: "all 0.2s",
              fontFamily: "monospace",
              opacity: isRunning ? 0.5 : 1,
              whiteSpace: "nowrap",
            }}
            onMouseEnter={(e) => {
              if (!isRunning && !isTracing) {
                e.currentTarget.style.backgroundColor = "rgba(52,211,153,0.22)";
                e.currentTarget.style.borderColor = "rgba(52,211,153,0.55)";
              }
            }}
            onMouseLeave={(e) => {
              if (!isRunning && !isTracing) {
                e.currentTarget.style.backgroundColor = showTracer
                  ? "rgba(52,211,153,0.25)"
                  : "rgba(52,211,153,0.1)";
                e.currentTarget.style.borderColor = showTracer
                  ? "rgba(52,211,153,0.55)"
                  : "rgba(52,211,153,0.3)";
              }
            }}
          >
            <span style={{ fontSize: "14px", lineHeight: 1 }}>⚡</span>
            {isTracing ? "Tracing…" : "π-tracer"}
          </button>

          <button
            onClick={() => setOutputPanelOpen(!outputPanelOpen)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              padding: "8px 16px",
              borderRadius: "8px",
              border: "1px solid rgba(168,85,247,0.3)",
              backgroundColor: outputPanelOpen
                ? "rgba(168,85,247,0.25)"
                : "rgba(168,85,247,0.15)",
              color: "#e9d5ff",
              fontSize: "13px",
              fontWeight: 600,
              cursor: "pointer",
              transition: "all 0.2s",
              fontFamily: "monospace",
              position: "relative",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = "rgba(168,85,247,0.3)";
              e.currentTarget.style.borderColor = "rgba(168,85,247,0.5)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = outputPanelOpen
                ? "rgba(168,85,247,0.25)"
                : "rgba(168,85,247,0.15)";
              e.currentTarget.style.borderColor = "rgba(168,85,247,0.3)";
            }}
          >
            <SquareTerminal size={14} />
            Output
            {output.length > 0 && !outputPanelOpen && (
              <span
                style={{
                  position: "absolute",
                  top: "-4px",
                  right: "-4px",
                  backgroundColor: "#ef4444",
                  borderRadius: "50%",
                  width: "8px",
                  height: "8px",
                  boxShadow: "0 0 4px #ef4444",
                }}
              />
            )}
          </button>

          <button
            onClick={onToggleChat}
            disabled={serverStatus !== "ready"}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              padding: "8px 16px",
              borderRadius: "8px",
              border: "1px solid rgba(168,85,247,0.3)",
              backgroundColor: isChatOpen
                ? "rgba(168,85,247,0.25)"
                : "rgba(168,85,247,0.15)",
              color: serverStatus !== "ready" ? "#64748b" : "#e9d5ff",
              fontSize: "13px",
              fontWeight: 600,
              cursor: serverStatus !== "ready" ? "not-allowed" : "pointer",
              transition: "all 0.2s",
              fontFamily: "monospace",
              opacity: serverStatus !== "ready" ? 0.5 : 1,
            }}
            onMouseEnter={(e) => {
              if (serverStatus === "ready") {
                e.currentTarget.style.backgroundColor = "rgba(168,85,247,0.3)";
                e.currentTarget.style.borderColor = "rgba(168,85,247,0.5)";
              }
            }}
            onMouseLeave={(e) => {
              if (serverStatus === "ready") {
                e.currentTarget.style.backgroundColor = isChatOpen
                  ? "rgba(168,85,247,0.25)"
                  : "rgba(168,85,247,0.15)";
                e.currentTarget.style.borderColor = "rgba(168,85,247,0.3)";
              }
            }}
          >
            <MessageSquare size={14} />
            {serverStatus !== "ready" ? "Server Loading..." : "AI Chat"}
          </button>
        </div>
      </div>

      {/* --- Monaco Editor --- */}
      <div
        style={{
          flex: 1,
          position: "relative",
          overflow: "hidden",
          transition: "opacity 0.7s",
          opacity: isLoaded ? 1 : 0,
          height: outputPanelOpen
            ? `calc(100% - ${outputPanelHeight}px - 26px)`
            : "auto",
        }}
      >
        <Editor
          height="100%"
          language={LANGUAGES.find(l => l.id === language)?.monacoLang || "python"}
          value={code}
          onChange={(value) => setCode(value || "")}
          onMount={handleEditorDidMount}
          theme="purple-haze"
          options={{
            fontFamily: "Consolas, 'Courier New', monospace",
            fontSize: 14,
            lineHeight: 20,
            fontLigatures: false,
            minimap: {
              enabled: true,
              side: "right",
              showSlider: "mouseover",
              renderCharacters: false,
              maxColumn: 80,
            },
            scrollbar: {
              vertical: "visible",
              horizontal: "hidden",
              useShadows: false,
              verticalScrollbarSize: 10,
              horizontalScrollbarSize: 10,
            },
            lineNumbers: "on",
            renderLineHighlight: "all",
            cursorBlinking: "smooth",
            cursorSmoothCaretAnimation: false,
            smoothScrolling: true,
            padding: { top: 16, bottom: 16 },
            tabSize: 4,
            automaticLayout: true,
            wordWrap: "off",
            folding: true,
            glyphMargin: false,
            lineDecorationsWidth: 10,
            lineNumbersMinChars: 4,
            renderWhitespace: "none",
            bracketPairColorization: {
              enabled: true,
            },
            scrollBeyondLastLine: false,
            overviewRulerBorder: false,
          }}
        />
      </div>

      {/* Visualizer Modal Overlay */}
      {showVisualizer && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0,0,0,0.8)",
            zIndex: 1000,
            display: "flex",
            flexDirection: "column",
            backdropFilter: "blur(8px)",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              padding: "16px 24px",
              borderBottom: "1px solid rgba(255,255,255,0.1)",
              backgroundColor: "rgba(10,6,18,0.9)",
            }}
          >
            <div
              style={{
                fontSize: "18px",
                fontWeight: 600,
                color: "#e9d5ff",
                display: "flex",
                alignItems: "center",
                gap: "12px",
              }}
            >
              <Eye size={20} color="#a855f7" />
              <span>Flow Visualizer</span>
            </div>
            <button
              onClick={() => setShowVisualizer(false)}
              style={{
                padding: "8px 16px",
                borderRadius: "8px",
                border: "1px solid rgba(168,85,247,0.3)",
                backgroundColor: "rgba(168,85,247,0.15)",
                color: "#e9d5ff",
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
                transition: "all 0.2s",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = "rgba(168,85,247,0.25)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = "rgba(168,85,247,0.15)";
              }}
            >
              Close Visualizer
            </button>
          </div>
          <div style={{ flex: 1, overflow: "hidden" }}>
            <CodeFlowChartViewer
              flowchartData={flowchartData}
              isLoading={isGenerating}
            />
          </div>
        </div>
      )}

      {/* ── Step-by-Step Execution Tracer Modal ─────────────────────────── */}
      <ExecutionVisualizerModal
        isOpen={showTracer}
        onClose={() => setShowTracer(false)}
        steps={tracerSteps}
        varMeta={tracerVarMeta}
        code={code}
        language={language}
        onInputSubmit={handleTracerInputSubmit}
        initialOptions={tracerOptions}
        onRefreshTrace={handleTrace}
      />

      {/* --- Output Panel --- */}
      {outputPanelOpen && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            height: `${outputPanelHeight}px`,
            borderTop: "1px solid rgba(255,255,255,0.1)",
            backgroundColor: "#0a0612",
            flexShrink: 0,
          }}
        >
          {/* Output Header */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              padding: "8px 16px",
              borderBottom: "1px solid rgba(255,255,255,0.05)",
              backgroundColor: "#050309",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                fontSize: "12px",
                fontWeight: 600,
                color: "#a855f7",
                textTransform: "uppercase",
                letterSpacing: "0.05em",
              }}
            >
              <SquareTerminal size={14} />
              <span>Output</span>
              {isRunning && (
                <span
                  style={{
                    color: "#94a3b8",
                    fontSize: "11px",
                    fontWeight: 400,
                  }}
                >
                  (Running...)
                </span>
              )}
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                onClick={() => setOutput([])}
                style={{
                  padding: "4px 12px",
                  fontSize: "11px",
                  borderRadius: "4px",
                  border: "1px solid rgba(168,85,247,0.2)",
                  backgroundColor: "rgba(168,85,247,0.1)",
                  color: "#94a3b8",
                  cursor: "pointer",
                  transition: "all 0.2s",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor =
                    "rgba(168,85,247,0.2)";
                  e.currentTarget.style.color = "#e9d5ff";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor =
                    "rgba(168,85,247,0.1)";
                  e.currentTarget.style.color = "#94a3b8";
                }}
              >
                Clear
              </button>
              <button
                onClick={() => setOutputPanelOpen(false)}
                style={{
                  padding: "4px 12px",
                  fontSize: "11px",
                  borderRadius: "4px",
                  border: "1px solid rgba(168,85,247,0.2)",
                  backgroundColor: "rgba(168,85,247,0.1)",
                  color: "#94a3b8",
                  cursor: "pointer",
                  transition: "all 0.2s",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor =
                    "rgba(168,85,247,0.2)";
                  e.currentTarget.style.color = "#e9d5ff";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor =
                    "rgba(168,85,247,0.1)";
                  e.currentTarget.style.color = "#94a3b8";
                }}
              >
                Close
              </button>
            </div>
          </div>

          {/* Output Content */}
          <div
            className="output-terminal-content"
            style={{
              flex: 1,
              overflow: "auto",
              padding: "12px 16px",
              fontFamily: "Consolas, monospace",
              fontSize: "13px",
              lineHeight: "1.6",
            }}
          >
            {output.length === 0 ? (
              <div
                style={{
                  color: "#64748b",
                  fontStyle: "italic",
                  textAlign: "center",
                  marginTop: "20px",
                }}
              >
                No output yet. Run your code to see results.
              </div>
            ) : (
              output.map((item, index) => (
                <div
                  key={index}
                  style={{
                    marginBottom: item.type === "input" ? "4px" : "8px",
                    padding: item.type === "input" ? "4px 12px" : "8px 12px",
                    borderRadius: "4px",
                    backgroundColor:
                      item.type === "error"
                        ? "rgba(239,68,68,0.1)"
                        : item.type === "stderr"
                          ? "rgba(251,191,36,0.1)"
                          : item.type === "success"
                            ? "rgba(34,197,94,0.1)"
                            : item.type === "info"
                              ? "rgba(59,130,246,0.1)"
                              : item.type === "input"
                                ? "rgba(139,92,246,0.15)"
                                : "rgba(168,85,247,0.05)",
                    borderLeft: `3px solid ${
                      item.type === "error"
                        ? "#ef4444"
                        : item.type === "stderr"
                          ? "#fbbf24"
                          : item.type === "success"
                            ? "#22c55e"
                            : item.type === "info"
                              ? "#3b82f6"
                              : item.type === "input"
                                ? "#8b5cf6"
                                : "#a855f7"
                    }`,
                    color:
                      item.type === "error"
                        ? "#fca5a5"
                        : item.type === "stderr"
                          ? "#fcd34d"
                          : item.type === "success"
                            ? "#86efac"
                            : item.type === "info"
                              ? "#93c5fd"
                              : item.type === "input"
                                ? "#c4b5fd"
                                : "#e2e8f0",
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                  }}
                >
                  {item.type === "input" && (
                    <span style={{ color: "#8b5cf6", marginRight: "8px" }}>
                      {">"}
                    </span>
                  )}
                  {item.content}
                </div>
              ))
            )}

            {/* Interactive Input Field */}
            {waitingForInput && (
              <form
                onSubmit={handleInputSubmit}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  marginTop: "12px",
                  padding: "8px 12px",
                  borderRadius: "4px",
                  backgroundColor: "rgba(139,92,246,0.1)",
                  borderLeft: "3px solid #8b5cf6",
                }}
              >
                <span style={{ color: "#8b5cf6", fontWeight: "bold" }}>
                  {">"}
                </span>
                <input
                  ref={inputFieldRef}
                  type="text"
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  autoFocus
                  style={{
                    flex: 1,
                    backgroundColor: "rgba(168,85,247,0.1)",
                    border: "1px solid rgba(168,85,247,0.3)",
                    borderRadius: "4px",
                    padding: "6px 12px",
                    color: "#e2e8f0",
                    fontFamily: "Consolas, monospace",
                    fontSize: "13px",
                    outline: "none",
                    transition: "all 0.2s",
                  }}
                  onFocus={(e) => {
                    e.currentTarget.style.borderColor = "rgba(168,85,247,0.6)";
                    e.currentTarget.style.backgroundColor =
                      "rgba(168,85,247,0.15)";
                  }}
                  onBlur={(e) => {
                    e.currentTarget.style.borderColor = "rgba(168,85,247,0.3)";
                    e.currentTarget.style.backgroundColor =
                      "rgba(168,85,247,0.1)";
                  }}
                  placeholder="Type input and press Enter..."
                />
                <button
                  type="submit"
                  style={{
                    padding: "6px 16px",
                    borderRadius: "4px",
                    border: "1px solid rgba(168,85,247,0.3)",
                    backgroundColor: "rgba(168,85,247,0.2)",
                    color: "#e9d5ff",
                    fontSize: "12px",
                    fontWeight: 600,
                    cursor: "pointer",
                    transition: "all 0.2s",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor =
                      "rgba(168,85,247,0.3)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor =
                      "rgba(168,85,247,0.2)";
                  }}
                >
                  Send
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* --- Footer / Status Bar --- */}
      <div
        style={{
          display: "flex",
          height: "26px",
          alignItems: "center",
          justifyContent: "space-between",
          borderTop: "1px solid rgba(255,255,255,0.05)",
          backgroundColor: "#080510",
          padding: "0 16px",
          fontSize: "11px",
          color: "#64748b",
          userSelect: "none",
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "6px",
              color: pyodideReady ? "#22c55e" : "#fbbf24",
            }}
          >
            <div
              style={{
                height: "6px",
                width: "6px",
                borderRadius: "9999px",
                backgroundColor: pyodideReady ? "#22c55e" : "#fbbf24",
                boxShadow: pyodideReady ? "0 0 4px #22c55e" : "0 0 4px #fbbf24",
              }}
            />
            <span>{pyodideReady ? "PYTHON" : "PY..."}</span>
          </div>
          <span style={{ cursor: "pointer" }}>main*</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          <span>
            Ln {cursorPos.line}, Col {cursorPos.col}
          </span>
          <span>UTF-8</span>
          <span>{LANGUAGES.find(l => l.id === language)?.name || "Python"}</span>
        </div>
      </div>

      {/* Loading Overlay */}
      {!isLoaded && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 100,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: "8px",
            backgroundColor: "#050309",
          }}
        >
          <Zap
            size={32}
            color="#a855f7"
            style={{
              animation: "pulse 1s cubic-bezier(0.4, 0, 0.6, 1) infinite",
            }}
          />
          <span
            style={{
              fontFamily: "monospace",
              fontSize: "12px",
              letterSpacing: "0.2em",
              color: "rgba(168,85,247,0.5)",
            }}
          >
            INITIALIZING NEURAL LINK...
          </span>
        </div>
      )}

      {/* Pulse animation */}
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@300;400;500;700&display=swap');

        * {
          margin: 0;
          padding: 0;
          box-sizing: border-box;
        }

        body, html {
          margin: 0 !important;
          padding: 0 !important;
          overflow: hidden;
          width: 100%;
          height: 100%;
        }

        #root {
          margin: 0;
          padding: 0;
          width: 100%;
          height: 100%;
        }

        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }

        @keyframes slideIn {
          from {
            opacity: 0;
            transform: scale(0.9) translateY(-20px);
          }
          to {
            opacity: 1;
            transform: scale(1) translateY(0);
          }
        }

        /* Custom scrollbar for output terminal */
        .output-terminal-content::-webkit-scrollbar {
          width: 6px;
          height: 6px;
        }

        .output-terminal-content::-webkit-scrollbar-track {
          background: rgba(15, 10, 25, 0.5);
          border-radius: 3px;
        }

        .output-terminal-content::-webkit-scrollbar-thumb {
          background: rgba(168, 85, 247, 0.3);
          border-radius: 3px;
          transition: background 0.2s;
        }

        .output-terminal-content::-webkit-scrollbar-thumb:hover {
          background: rgba(168, 85, 247, 0.5);
        }

        .output-terminal-content::-webkit-scrollbar-thumb:active {
          background: rgba(168, 85, 247, 0.7);
        }

        /* Firefox scrollbar */
        .output-terminal-content {
          scrollbar-width: thin;
          scrollbar-color: rgba(168, 85, 247, 0.3) rgba(15, 10, 25, 0.5);
        }
      `}</style>
    </div>
  );
}
