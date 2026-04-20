/**
 * javaTracer.js - Java Step Tracer (Fixed & Robust)
 * PythonTutor-style step-by-step execution visualization
 */

const MAX_STEPS = 800;

export async function runJavaTracer(code, inputs = [], options = {}) {
  const inputQueue = [...inputs];
  let inputIndex = 0;
  const heap = {};

  try {
    const steps = [];
    const lines = code.split('\n');
    const vars = {};
    let stepNum = 0;
    
    function serialize(value) {
      if (value === null) {
        if (!options.showPrimitivesAsObjects) return { type: 'primitive', repr: 'null' };
      }
      if (value === undefined) return { type: 'primitive', repr: 'undefined' };
      
      const isPrimitive = typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean' || value === null;
      
      if (isPrimitive && !options.showPrimitivesAsObjects) {
        if (typeof value === 'number') {
          return { type: 'primitive', repr: Number.isInteger(value) ? String(value) : String(value) };
        }
        if (typeof value === 'string') {
          const r = JSON.stringify(value);
          return { type: 'primitive', repr: r.length > 55 ? r.slice(0, 52) + '..."' : r };
        }
        if (typeof value === 'boolean') return { type: 'primitive', repr: String(value) };
        return { type: 'primitive', repr: 'null' };
      }

      // Handle as object
      const oid = `obj_${Math.random().toString(36).substr(2, 9)}`;
      
      if (Array.isArray(value)) {
        heap[oid] = {
          type: 'list', // Match ObjectsPanel expected types
          id: oid,
          elements: value.map(v => serialize(v))
        };
        return { type: 'ref', id: oid };
      }
      
      if (isPrimitive) {
        let stype = typeof value;
        if (value === null) stype = 'null';
        else if (stype === 'number') stype = Number.isInteger(value) ? 'Integer' : 'Double';
        else if (stype === 'string') stype = 'String';
        else if (stype === 'boolean') stype = 'Boolean';

        heap[oid] = {
          type: stype,
          id: oid,
          repr: String(value)
        };
        return { type: 'ref', id: oid };
      }

      return { type: 'other', repr: String(value) };
    }
    
    function evaluateExpr(expr, vars) {
      if (!expr) return null;
      expr = expr.trim();
      
      if (expr.startsWith('!')) {
        return !evaluateExpr(expr.slice(1), vars);
      }
      
      if (expr === 'true') return true;
      if (expr === 'false') return false;
      if (expr === 'null') return null;
      
      const num = parseFloat(expr);
      if (!isNaN(num) && !expr.includes(' ')) return num;
      
      if (expr.startsWith('"') && expr.endsWith('"')) {
        return expr.slice(1, -1);
      }
      
      // Array access
      const arrMatch = expr.match(/^(\w+)\s*\[(.+)\]$/);
      if (arrMatch) {
        const arr = vars[arrMatch[1]];
        const idx = evaluateExpr(arrMatch[2], vars);
        if (Array.isArray(arr) && typeof idx === 'number') {
          return arr[idx] ?? 0;
        }
      }
      
      // Array length
      const lenMatch = expr.match(/^(\w+)\.length$/);
      if (lenMatch) {
        const arr = vars[lenMatch[1]];
        return Array.isArray(arr) ? arr.length : 0;
      }
      
      // Math methods
      const mathMatch = expr.match(/^Math\.(abs|sqrt|max|min|random|pow|floor|ceil|round)\s*\(([^)]*)\)$/);
      if (mathMatch) {
        const [, method, args] = mathMatch;
        const nums = args.split(',').map(a => evaluateExpr(a.trim(), vars) || 0);
        switch (method) {
          case 'abs': return Math.abs(nums[0]);
          case 'sqrt': return Math.sqrt(nums[0]);
          case 'max': return Math.max(nums[0], nums[1]);
          case 'min': return Math.min(nums[0], nums[1]);
          case 'pow': return Math.pow(nums[0], nums[1]);
          case 'random': return Math.random();
          case 'floor': return Math.floor(nums[0]);
          case 'ceil': return Math.ceil(nums[0]);
          case 'round': return Math.round(nums[0]);
        }
      }
      
      if (expr === 'Math.PI') return Math.PI;
      if (expr === 'Math.E') return Math.E;
      
      // Variable
      if (vars[expr] !== undefined) {
        return vars[expr];
      }
      
      // Binary ops
      const ops = [
        ['||'], ['&&'],
        ['==', '!='], ['<=', '>=', '<', '>'],
        ['+', '-'], ['*', '/', '%']
      ];
      
      const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      
      for (const opGroup of ops) {
        const pattern = new RegExp(`^(.+?)\\s*(${opGroup.map(escapeRegex).join('|')})\\s*(.+)$`);
        const match = expr.match(pattern);
        if (match) {
          const l = evaluateExpr(match[1], vars);
          const r = evaluateExpr(match[3], vars);
          const op = match[2];
          switch (op) {
            case '+': return (l || 0) + (r || 0);
            case '-': return (l || 0) - (r || 0);
            case '*': return (l || 0) * (r || 0);
            case '/': return (l || 0) / (r || 0);
            case '%': return (l || 0) % (r || 0);
            case '==': return l == r;
            case '!=': return l != r;
            case '<=': return l <= r;
            case '>=': return l >= r;
            case '<': return l < r;
            case '>': return l > r;
            case '&&': return !!l && !!r;
            case '||': return !!l || !!r;
          }
        }
      }
      
      return null;
    }

    function parseScannerValue(rawValue, method) {
      const text = String(rawValue ?? '');
      if (method === 'nextLine' || method === 'next') {
        return method === 'next' ? (text.trim().split(/\s+/)[0] ?? '') : text;
      }
      const num = parseFloat(text);
      if (Number.isNaN(num)) return 0;
      if (method === 'nextInt') return Math.trunc(num);
      return num;
    }

    function consumeScannerInput(scannerName, method, lineNo) {
      if (vars[scannerName]?.type !== 'scanner') {
        return null;
      }
      if (inputIndex >= inputQueue.length) {
        // Trigger input_requested step
        steps.push({
          ...createStep('input_requested', lineNo, vars),
          logMsg: `Line ${lineNo}: Waiting for input for ${scannerName}`
        });
        return { __input_requested: true };
      }
      const raw = inputQueue[inputIndex] ?? '';
      inputIndex++;
      return parseScannerValue(raw, method);
    }
    
    function createStep(event, lineNo, vars, output = '') {
      const frameVars = {};
      for (const [k, v] of Object.entries(vars)) {
        if (k.startsWith('__')) continue;
        frameVars[k] = serialize(v);
      }

      return {
        stepNum: stepNum++,
        event,
        lineNo: lineNo || 1,
        funcName: 'main',
        frames: [{
          id: `frame_main_${lineNo || 1}`,
          name: 'main',
          lineNo: lineNo || 1,
          variables: frameVars
        }],
        heap: { ...heap },
        returnVal: null,
        output
      };
    }
    
    function computeChanges(prevStep, currStep) {
      const frameChanges = {};
      const heapChanges = {};
      if (!prevStep) return { frameChanges, heapChanges };
      
      const prevFrame = prevStep.frames?.[0];
      const currFrame = currStep.frames?.[0];
      
      if (currFrame) {
        const fc = {};
        for (const [vn, vv] of Object.entries(currFrame.variables || {})) {
          const pv = prevFrame?.variables?.[vn];
          if (pv === undefined) fc[vn] = 'created';
          else if (JSON.stringify(pv) !== JSON.stringify(vv)) fc[vn] = 'changed';
        }
        for (const vn of Object.keys(prevFrame?.variables || {})) {
          if (!(vn in (currFrame.variables || {}))) fc[vn] = 'deleted';
        }
        frameChanges[currFrame.id] = fc;
      }

      // Heap changes
      const prevHeap = prevStep.heap || {};
      for (const [oid, obj] of Object.entries(currStep.heap || {})) {
        if (!(oid in prevHeap)) {
          heapChanges[oid] = 'created';
        } else if (JSON.stringify(prevHeap[oid]) !== JSON.stringify(obj)) {
          heapChanges[oid] = 'changed';
        }
      }
      
      return { frameChanges, heapChanges };
    }
    
    function buildLogMessage(step, prevStep, lines) {
      const ln = step.lineNo || 1;
      const lineText = (lines[ln - 1] || '').trim();
      
      if (step.event === 'call') return `Line ${ln}: main() called`;
      if (step.event === 'return') return `Line ${ln}: return ${step.returnVal?.repr || 'void'}`;
      if (step.output) return `Line ${ln}: ${step.output}`;
      
      const descs = [];
      const fc = computeChanges(prevStep, step).frameChanges[step.frames?.[0]?.id] || {};
      
      for (const [vn, ct] of Object.entries(fc)) {
        if (vn.startsWith('__')) continue;
        const val = step.frames?.[0]?.variables?.[vn];
        const valStr = Array.isArray(val) ? JSON.stringify(val) : String(val || '');
        if (ct === 'created') descs.push(`${vn} = ${valStr}`);
        else if (ct === 'changed') descs.push(`${vn} → ${valStr}`);
      }
      
      return descs.length ? `Line ${ln}: ${descs.join(', ')}` : `Line ${ln}: ${lineText}`;
    }
    
    // Find main() method
    let mainStart = -1;
    let mainEnd = lines.length - 1;
    
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.includes('public static void main')) {
        mainStart = i;
        
        // Find matching closing brace
        let braceCount = 0;
        let foundOpen = false;
        
        for (let j = i; j < lines.length; j++) {
          for (const ch of lines[j]) {
            if (ch === '{') {
              braceCount++;
              foundOpen = true;
            }
            if (ch === '}') braceCount--;
          }
          if (foundOpen && braceCount === 0) {
            mainEnd = j;
            break;
          }
        }
        
        if (mainEnd < mainStart) {
          mainEnd = lines.length - 1;
        }
        
        break;
      }
    }
    
    if (mainStart < 0) {
      mainStart = 0;
      mainEnd = lines.length - 1;
    }
    
    mainStart = Math.max(0, mainStart);
    mainEnd = Math.max(mainStart, mainEnd);
    
    // Pre-calculate jump points for braces
    const jumpMap = {};
    const braceStack = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      let inString = false;
      for (let j = 0; j < line.length; j++) {
        if (line[j] === '"' && (j === 0 || line[j-1] !== '\\')) inString = !inString;
        if (!inString) {
          if (line[j] === '{') braceStack.push(i + 1);
          if (line[j] === '}') {
            const open = braceStack.pop();
            if (open) {
              if (!jumpMap[open]) jumpMap[open] = i + 1;
              if (!jumpMap[i + 1]) jumpMap[i + 1] = open;
            }
          }
        }
      }
    }

    function getBlockEnd(pc) {
      if (jumpMap[pc]) return jumpMap[pc];
      if (pc < lines.length && lines[pc].trim() === '{') {
        return jumpMap[pc + 1] || (pc + 1);
      }
      return pc + 1; // single line body fallback
    }

    // Ensure valid range
    mainStart = Math.max(0, mainStart);
    mainEnd = Math.max(mainStart, mainEnd);
    
    // Add initial call step
    steps.push(createStep('call', mainStart + 1, {}));
    
    // Micro-Interpreter execution loop
    let pc = mainStart + 1;
    let iterations = 0;
    const MAX_ITERATIONS = 5000; // Safety brake

    while (pc <= mainEnd && steps.length < MAX_STEPS && iterations < MAX_ITERATIONS) {
      iterations++;
      const line = lines[pc - 1];
      if (!line) { pc++; continue; }
      
      const trimmed = line.trim();
      
      // Skip empty lines, comments, imports, class declarations, and explicit braces
      if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('/*') || 
          trimmed.startsWith('import ') || trimmed.startsWith('public class') ||
          trimmed.startsWith('class ') || trimmed === '{') {
        pc++;
        continue;
      }

      // Handle closing braces (end of blocks)
      if (trimmed === '}') {
        let openPc = jumpMap[pc];
        if (openPc) {
          let openLine = lines[openPc - 1]?.trim() || '';
          if (openLine === '{') {
            openPc--;
            openLine = lines[openPc - 1]?.trim() || '';
          }
          if (openLine.startsWith('while') || openLine.startsWith('for')) {
            pc = openPc;
            continue;
          }
        }
        pc++;
        continue;
      }

      // ── IF / ELSE IF / ELSE ────────────────────────────────────────────────
      const ifMatch = trimmed.match(/^if\s*\((.+)\)\s*\{?$/);
      if (ifMatch) {
        const cond = evaluateExpr(ifMatch[1], vars);
        steps.push(createStep('line', pc, vars, `if (${ifMatch[1]}) is ${!!cond}`));
        if (cond) {
          pc++;
        } else {
          pc = getBlockEnd(pc) + 1;
        }
        continue;
      }

      if (trimmed.startsWith('else')) {
        pc = getBlockEnd(pc) + 1;
        continue;
      }

      // ── WHILE ──────────────────────────────────────────────────────────────
      const whileMatch = trimmed.match(/^while\s*\((.+)\)\s*\{?$/);
      if (whileMatch) {
        const cond = evaluateExpr(whileMatch[1], vars);
        steps.push(createStep('line', pc, vars, `while (${whileMatch[1]}) is ${!!cond}`));
        if (cond) {
          pc++;
        } else {
          pc = getBlockEnd(pc) + 1;
        }
        continue;
      }

      // ── FOR ────────────────────────────────────────────────────────────────
      const forMatch = trimmed.match(/^for\s*\((.*?);(.*?);(.*?)\)\s*\{?$/);
      if (forMatch) {
        const header = pc;
        const init = forMatch[1].trim();
        const condStr = forMatch[2].trim();
        const inc = forMatch[3].trim();

        const loopKey = `__for_${pc}`;
        if (vars[loopKey] === undefined) {
          if (init) {
            init.split(',').forEach(s => {
              const part = s.trim();
              if (part.includes('=')) {
                const eqIdx = part.indexOf('=');
                const vName = part.substring(0, eqIdx).trim().replace(/^(int|double|float|long|String|char|boolean)\s+/, '');
                const expr = part.substring(eqIdx + 1).trim();
                vars[vName] = evaluateExpr(expr, vars);
              }
            });
          }
          vars[loopKey] = 0;
        } else {
          if (inc) {
            inc.split(',').forEach(s => {
              const part = s.trim();
              if (part.includes('++')) {
                const v = part.replace('++', '').trim();
                vars[v] = (Number(vars[v]) || 0) + 1;
              } else if (part.includes('--')) {
                const v = part.replace('--', '').trim();
                vars[v] = (Number(vars[v]) || 0) - 1;
              } else if (part.includes('+=')) {
                const [v, e] = part.split('+=').map(x => x.trim());
                vars[v] = (Number(vars[v]) || 0) + (evaluateExpr(e, vars) || 0);
              } else if (part.includes('-=')) {
                const [v, e] = part.split('-=').map(x => x.trim());
                vars[v] = (Number(vars[v]) || 0) - (evaluateExpr(e, vars) || 0);
              } else if (part.includes('=')) {
                const [v, e] = part.split('=').map(x => x.trim());
                vars[v] = evaluateExpr(e, vars);
              }
            });
          }
        }

        const cond = condStr === '' ? true : evaluateExpr(condStr, vars);
        steps.push(createStep('line', pc, vars, `for condition is ${!!cond}`));
        
        if (cond) {
          pc++;
        } else {
          delete vars[loopKey];
          pc = getBlockEnd(pc) + 1;
        }
        continue;
      }

      // ── SIMPLE STATEMENTS ──────────────────────────────────────────────────
      let output = '';
      
      // System.out.println
      const printMatch = trimmed.match(/System\.out\.(print(?:ln)?)\s*\((.+)\)\s*;?$/);
      if (printMatch) {
        const [, method, content] = printMatch;
        let result = '';
        if (content.includes('+')) {
          result = content.split('+').map(p => {
            p = p.trim();
            if (p.startsWith('"') && p.endsWith('"')) return p.slice(1, -1);
            const val = evaluateExpr(p, vars);
            return val !== null ? String(val) : p;
          }).join('');
        } else {
          const val = evaluateExpr(content.trim(), vars);
          result = val !== null ? String(val) : content;
        }
        output = result + (method === 'println' ? '\n' : '');
        steps.push(createStep('line', pc, vars, output));
        pc++;
        continue;
      }
      
      // Scanner init
      const scannerMatch = trimmed.match(/Scanner\s+(\w+)\s*=\s*new\s+Scanner\s*\(\s*System\.in\s*\)\s*;?$/);
      if (scannerMatch) {
        vars[scannerMatch[1]] = { type: 'scanner' };
        steps.push(createStep('line', pc, vars));
        pc++;
        continue;
      }
      
      // scanner.nextInt() etc.
      const scannerInputMatch = trimmed.match(/^(\w+)\.(nextInt|nextDouble|nextFloat|nextLong|next|nextLine)\s*\(\s*\)\s*;?$/);
      if (scannerInputMatch) {
        const [, scannerName, method] = scannerInputMatch;
        const result = consumeScannerInput(scannerName, method, pc);
        if (result && result.__input_requested) break;
        if (result !== null) {
          vars.__lastScannerInput = result;
          steps.push(createStep('line', pc, vars, `[Input: ${result}]`));
          pc++;
          continue;
        }
      }

      const scannerDeclMatch = trimmed.match(/^(?:final\s+)?(String|int|double|float|long)\s+(\w+)\s*=\s*(\w+)\.(nextInt|nextDouble|nextFloat|nextLong|next|nextLine)\s*\(\s*\)\s*;?$/);
      if (scannerDeclMatch) {
        const [, declaredType, varName, scannerName, method] = scannerDeclMatch;
        const result = consumeScannerInput(scannerName, method, pc);
        if (result && result.__input_requested) break;
        if (result !== null) {
          if (declaredType === 'String') vars[varName] = String(result);
          else if (declaredType === 'int' || declaredType === 'long') vars[varName] = Math.trunc(Number(result) || 0);
          else vars[varName] = Number(result) || 0;
          steps.push(createStep('line', pc, vars, `[Input: ${vars[varName]}]`));
          pc++;
          continue;
        }
      }

      const scannerAssignMatch = trimmed.match(/^(\w+)\s*=\s*(\w+)\.(nextInt|nextDouble|nextFloat|nextLong|next|nextLine)\s*\(\s*\)\s*;?$/);
      if (scannerAssignMatch) {
        const [, varName, scannerName, method] = scannerAssignMatch;
        const result = consumeScannerInput(scannerName, method, pc);
        if (result && result.__input_requested) break;
        if (result !== null) {
          vars[varName] = result;
          steps.push(createStep('line', pc, vars, `[Input: ${result}]`));
          pc++;
          continue;
        }
      }
      
      // Variable Declarations
      const intMatch = trimmed.match(/^(?:final\s+)?int\s+(\w+)\s*=\s*(.+?)\s*;?$/);
      if (intMatch) {
        const [, name, expr] = intMatch;
        vars[name] = evaluateExpr(expr, vars) ?? 0;
        steps.push(createStep('line', pc, vars));
        pc++;
        continue;
      }
      
      const doubleMatch = trimmed.match(/^(?:final\s+)?double\s+(\w+)\s*=\s*(.+?)\s*;?$/);
      if (doubleMatch) {
        const [, name, expr] = doubleMatch;
        vars[name] = evaluateExpr(expr, vars) ?? 0.0;
        steps.push(createStep('line', pc, vars));
        pc++;
        continue;
      }
      
      const boolMatch = trimmed.match(/^(?:final\s+)?boolean\s+(\w+)\s*=\s*(.+?)\s*;?$/);
      if (boolMatch) {
        const [, name, expr] = boolMatch;
        vars[name] = evaluateExpr(expr, vars) ?? false;
        steps.push(createStep('line', pc, vars));
        pc++;
        continue;
      }
      
      const stringMatch = trimmed.match(/^String\s+(\w+)\s*=\s*(.+?)\s*;?$/);
      if (stringMatch) {
        const [, name, val] = stringMatch;
        if (val.startsWith('"') && val.endsWith('"')) vars[name] = val.slice(1, -1);
        else vars[name] = evaluateExpr(val, vars) ?? '';
        steps.push(createStep('line', pc, vars));
        pc++;
        continue;
      }
      
      const arrInitMatch = trimmed.match(/^(\w+)\[\]\s+(\w+)\s*=\s*\{(.+?)\}\s*;?$/);
      if (arrInitMatch) {
        const [, , name, elements] = arrInitMatch;
        vars[name] = elements.split(',').map(s => parseInt(s.trim()) || 0);
        steps.push(createStep('line', pc, vars));
        pc++;
        continue;
      }
      
      const arrNewMatch = trimmed.match(/^(\w+)\[\]\s+(\w+)\s*=\s*new\s+\w+\s*\[\s*(.+?)\s*\]\s*;?$/);
      if (arrNewMatch) {
        const [, , name, sizeExpr] = arrNewMatch;
        const size = evaluateExpr(sizeExpr, vars);
        vars[name] = new Array(parseInt(size) || 0).fill(0);
        steps.push(createStep('line', pc, vars));
        pc++;
        continue;
      }
      
      const arrAssignMatch = trimmed.match(/^(\w+)\s*\[\s*(.+?)\s*\]\s*=\s*(.+?)\s*;?$/);
      if (arrAssignMatch) {
        const [, arrName, idxExpr, valExpr] = arrAssignMatch;
        if (Array.isArray(vars[arrName])) {
          const idx = evaluateExpr(idxExpr, vars);
          vars[arrName][idx] = evaluateExpr(valExpr, vars);
        }
        steps.push(createStep('line', pc, vars));
        pc++;
        continue;
      }
      
      const assignMatch = trimmed.match(/^(\w+)\s*=\s*(.+?)\s*;?$/);
      if (assignMatch) {
        const [, name, expr] = assignMatch;
        if (!['if', 'while', 'for', 'return', 'System'].includes(name)) {
          vars[name] = evaluateExpr(expr, vars);
          steps.push(createStep('line', pc, vars));
        }
        pc++;
        continue;
      }
      
      const incMatch = trimmed.match(/^(\w+)\s*(\+\+|--)\s*;?$/);
      if (incMatch) {
        const [, name, op] = incMatch;
        if (typeof vars[name] === 'number') {
          vars[name] = op === '++' ? vars[name] + 1 : vars[name] - 1;
        }
        steps.push(createStep('line', pc, vars));
        pc++;
        continue;
      }
      
      if (trimmed.startsWith('return')) {
        const retMatch = trimmed.match(/return\s*(.+?)?\s*;?$/);
        const retVal = retMatch && retMatch[1] ? evaluateExpr(retMatch[1], vars) : null;
        steps.push({
          ...createStep('return', pc, vars),
          returnVal: serialize(retVal)
        });
        break;
      }

      // Default fall-through
      pc++;
    }
    
    // Add final return if needed
    if (steps.length > 0 && steps[steps.length - 1].event !== 'return') {
      steps.push(createStep('return', mainEnd + 1, vars));
    }
    
    // Ensure we have at least one step
    if (steps.length === 0) {
      steps.push(createStep('line', 1, {}));
    }
    
    // Post-process
    const varMeta = {};
    const processedSteps = steps.map((step, idx) => {
      const prevStep = idx > 0 ? steps[idx - 1] : null;
      const { frameChanges, heapChanges } = computeChanges(prevStep, step);
      try {
        return {
          ...step,
          frameChanges,
          heapChanges,
          logMsg: buildLogMessage(step, prevStep, lines)
        };
      } catch (e) {
        return {
          ...step,
          frameChanges,
          heapChanges,
          logMsg: `Line ${step.lineNo}`
        };
      }
    });
    
    return { steps: processedSteps, varMeta };
    
  } catch (error) {
    console.error('Java Tracer error:', error);
    return {
      steps: [{
        stepNum: 0,
        event: 'line',
        lineNo: 1,
        funcName: 'main',
        frames: [{
          id: 'frame_main_1',
          name: 'main',
          lineNo: 1,
          variables: {}
        }],
        heap: {},
        returnVal: null,
        logMsg: 'Error: ' + error.message
      }],
      varMeta: {}
    };
  }
}
