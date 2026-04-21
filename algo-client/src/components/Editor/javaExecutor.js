let javaOutputCallback = null;
let javaInputResolver = null;

export function setJavaOutputCallback(callback) {
  javaOutputCallback = callback;
}

export function setJavaInputResolver(resolver) {
  javaInputResolver = resolver;
}

export async function executeJava(code, inputCallback) {
  const variables = {};
  let output = '';
  let inputBuffer = [];
  let braceCount = 0;

  const print = (text) => {
    const formatted = text.replace(/\\n/g, '\n');
    if (javaOutputCallback) {
      javaOutputCallback(formatted, 'stdout');
    }
    output += formatted;
  };

  const parsePrint = (expr) => {
    const concatMatch = expr.match(/System\.out\.(print(?:ln)?)\s*\(\s*(.+)\s*\)\s*;?/);
    if (!concatMatch) return;

    const isLn = concatMatch[1] === 'println';
    let content = concatMatch[2].trim();

    const parts = [];
    let current = '';
    let inString = false;
    let parenDepth = 0;

    for (let i = 0; i < content.length; i++) {
      const char = content[i];
      
      if (char === '"') {
        inString = !inString;
        current += char;
      } else if (inString) {
        current += char;
      } else if (char === '(') {
        parenDepth++;
        current += char;
      } else if (char === ')') {
        parenDepth--;
        current += char;
      } else if (char === '+' && !inString && parenDepth === 0) {
        if (current.trim()) {
          parts.push(current.trim());
        }
        current = '';
      } else {
        current += char;
      }
    }
    
    if (current.trim()) {
      parts.push(current.trim());
    }

    let result = '';
    for (const part of parts) {
      if (part.startsWith('"') && part.endsWith('"')) {
        result += part.slice(1, -1);
      } else {
        const value = variables[part] !== undefined ? variables[part] : part;
        result += String(value);
      }
    }

    print(result + (isLn ? '\n' : ''));
  };

  const parseScanner = async (stmt) => {
    const scannerMatch = stmt.match(/Scanner\s+(\w+)\s*=\s*new\s+Scanner\s*\(\s*System\.in\s*\)\s*;?/);
    if (scannerMatch) {
      variables[`__scanner_${scannerMatch[1]}`] = { type: 'scanner', name: scannerMatch[1] };
      return;
    }

    const nextLineMatch = stmt.match(/String\s+(\w+)\s*=\s*(\w+)\.nextLine\s*\(\s*\)\s*;?/);
    if (nextLineMatch && inputCallback) {
      const varName = nextLineMatch[1];
      const input = await inputCallback('');
      variables[varName] = input;
      inputBuffer.push(input);
      return;
    }

    const nextIntMatch = stmt.match(/(?:int|Integer)\s+(\w+)\s*=\s*(\w+)\.nextInt\s*\(\s*\)\s*;?/);
    if (nextIntMatch && inputCallback) {
      const varName = nextIntMatch[1];
      const input = await inputCallback('');
      variables[varName] = parseInt(input) || 0;
      inputBuffer.push(input);
      return;
    }

    const nextDoubleMatch = stmt.match(/double\s+(\w+)\s*=\s*(\w+)\.nextDouble\s*\(\s*\)\s*;?/);
    if (nextDoubleMatch && inputCallback) {
      const varName = nextDoubleMatch[1];
      const input = await inputCallback('');
      variables[varName] = parseFloat(input) || 0.0;
      inputBuffer.push(input);
      return;
    }

    const scannerCloseMatch = stmt.match(/(\w+)\.close\s*\(\s*\)\s*;?/);
    if (scannerCloseMatch) {
      return;
    }
  };

  const parseVariable = (stmt) => {
    const varMatch = stmt.match(/(?:final\s+)?(?:int|double|float|String|boolean|char|long)\s+(\w+)\s*=\s*(.+?)\s*;?$/);
    if (varMatch) {
      const varName = varMatch[1];
      let value = varMatch[2].trim().replace(/;$/, '');
      
      if (!isNaN(value)) {
        variables[varName] = parseFloat(value);
      } else if (value === 'true' || value === 'false') {
        variables[varName] = value === 'true';
      } else if (value.startsWith('"') && value.endsWith('"')) {
        variables[varName] = value.slice(1, -1);
      } else if (value.startsWith("'") && value.endsWith("'")) {
        variables[varName] = value.charAt(1);
      } else {
        variables[varName] = variables[value] !== undefined ? variables[value] : value;
      }
    }
  };

  const executeStatement = async (stmt) => {
    stmt = stmt.trim();
    
    if (stmt.startsWith('//') || stmt.startsWith('/*')) {
      return;
    }

    if (stmt.startsWith('import ')) {
      return;
    }

    if (stmt.match(/Scanner\s+\w+\s*=/)) {
      await parseScanner(stmt);
      return;
    }

    if (stmt.match(/\w+\.next(Line|Int|Double)\s*\(/)) {
      await parseScanner(stmt);
      return;
    }

    if (stmt.match(/System\.out\.(print(?:ln)?)\s*\(/)) {
      parsePrint(stmt);
      return;
    }

    if (stmt.match(/String\s+\w+\s*=/)) {
      parseVariable(stmt);
      return;
    }

    if (stmt.match(/(?:final\s+)?int\s+\w+\s*=/)) {
      parseVariable(stmt);
      return;
    }

    if (stmt.match(/(?:final\s+)?double\s+\w+\s*=/)) {
      parseVariable(stmt);
      return;
    }

    if (stmt.match(/boolean\s+\w+\s*=/)) {
      parseVariable(stmt);
      return;
    }

    if (stmt.match(/char\s+\w+\s*=/)) {
      parseVariable(stmt);
      return;
    }
  };

  const lines = code.split('\n');
  let inMain = false;

  for (const line of lines) {
    const trimmed = line.trim();
    
    if (trimmed.includes('public static void main')) {
      inMain = true;
      continue;
    }

    if (trimmed.startsWith('public class')) {
      // Class declaration - not needed for execution
      continue;
    }

    if (inMain) {
      if (trimmed === '{') {
        braceCount++;
        continue;
      }
      if (trimmed === '}') {
        braceCount--;
        if (braceCount <= 0) break;
        continue;
      }
      if (braceCount > 0) {
        await executeStatement(trimmed);
      }
    }
  }

  return output;
}
