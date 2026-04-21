let cOutputCallback = null;
let cInputHandler = null;

export function setCOutputCallback(callback) {
  cOutputCallback = callback;
}

export function setCInputHandler(handler) {
  cInputHandler = handler;
}

export async function executeC(code, inputCallback) {
  const lines = code.split('\n');
  const variables = {};
  const functions = {};
  let output = '';
  let currentFunction = null;
  const inputBuffer = [];

  const print = (text) => {
    const formatted = formatPrintf(text);
    if (cOutputCallback) {
      cOutputCallback(formatted, 'stdout');
    }
    output += formatted;
  };

  const formatPrintf = (format) => {
    return format
      .replace(/\\n/g, '\n')
      .replace(/\\t/g, '\t')
      .replace(/%%/g, '%');
  };

  const getValue = (expr) => {
    expr = expr.trim();
    if (variables[expr] !== undefined) {
      return variables[expr];
    }
    if (!isNaN(expr)) {
      return parseFloat(expr);
    }
    if (expr.startsWith('"') && expr.endsWith('"')) {
      return expr.slice(1, -1);
    }
    if (expr.startsWith("'") && expr.endsWith("'")) {
      return expr.slice(1, -1);
    }
    return expr;
  };

  const parsePrintf = (format, args) => {
    let result = format.slice(1, -1);
    const argList = args.map(a => a.trim());
    
    result = result.replace(/\\n/g, '\n').replace(/\\t/g, '\t');
    
    let argIndex = 0;
    result = result.replace(/%(\d+)?(\.\d+)?([dfsxc])/g, (match, width, precision, type) => {
      const value = argList[argIndex++] || '';
      let formatted = '';
      
      switch (type) {
        case 's':
          formatted = String(variables[value] || value || '').replace(/^"|"$/g, '');
          break;
        case 'd':
        case 'c':
        case 'x':
          formatted = String(variables[value] || value || 0);
          break;
        case 'f':
          formatted = String(variables[value] || value || 0.0);
          if (precision) {
            const decimals = parseInt(precision.slice(1));
            formatted = parseFloat(formatted).toFixed(decimals);
          }
          break;
        default:
          formatted = match;
      }
      
      if (width && formatted.length < parseInt(width)) {
        formatted = ' '.repeat(parseInt(width) - formatted.length) + formatted;
      }
      
      return formatted;
    });
    
    return result;
  };

  const parseScanf = async (format, args) => {
    const argList = args.map(a => a.trim().replace(/&/g, ''));
    
    for (let i = 0; i < argList.length; i++) {
      const varName = argList[i];
      const typeMatch = format.match(/%(\d+)?(\.\d+)?([dfsxc])/g);
      
      if (typeMatch && typeMatch[i]) {
        const type = typeMatch[i].slice(-1);
        
        if (inputCallback) {
          const input = await inputCallback('');
          inputBuffer.push(input);
          
          switch (type) {
            case 's':
              variables[varName] = input.trim();
              break;
            case 'd':
              variables[varName] = parseInt(input) || 0;
              break;
            case 'f':
              variables[varName] = parseFloat(input) || 0.0;
              break;
            case 'c':
              variables[varName] = input.charCodeAt(0) || 0;
              break;
            default:
              variables[varName] = input.trim();
          }
        }
      }
    }
  };

  const executeStatement = async (stmt) => {
    stmt = stmt.trim();
    
    if (stmt.startsWith('//') || stmt.startsWith('/*')) {
      return;
    }

    if (stmt.startsWith('#include')) {
      return;
    }

    if (stmt.startsWith('printf')) {
      const match = stmt.match(/printf\s*\(\s*(".*")\s*(,\s*([^)]+))?\s*\)\s*;?/);
      if (match) {
        const format = match[1];
        const args = match[3] ? match[3].split(',') : [];
        print(parsePrintf(format, args));
      }
      return;
    }

    if (stmt.startsWith('scanf')) {
      const match = stmt.match(/scanf\s*\(\s*(".*")\s*,\s*([^)]+)\s*\)\s*;?/);
      if (match && inputCallback) {
        const format = match[1];
        const args = match[2].split(',');
        await parseScanf(format, args);
      }
      return;
    }

    if (stmt.match(/^int\s+main\s*\(/)) {
      currentFunction = 'main';
      return;
    }

    if (stmt.match(/^(void|int|char|float|double|String)\s+\w+\s*\(/)) {
      const funcMatch = stmt.match(/^(?:void|int|char|float|double|String)\s+(\w+)\s*\(/);
      if (funcMatch) {
        const funcName = funcMatch[1];
        functions[funcName] = stmt;
      }
      return;
    }

    if (stmt.includes('=') && !stmt.includes('==') && !stmt.includes('!=')) {
      const varMatch = stmt.match(/^(?:int|char|float|double|String)?\s*(\w+)\s*=\s*(.+?)\s*;?$/);
      if (varMatch) {
        const varName = varMatch[1];
        let value = varMatch[2].trim().replace(/;$/, '');
        
        if (value.includes('printf')) {
          const pMatch = value.match(/printf\s*\(\s*(".*")(?:\s*,\s*([^)]+))?\s*\)/);
          if (pMatch) {
            const format = pMatch[1];
            const args = pMatch[2] ? pMatch[2].split(',') : [];
            variables[varName] = parsePrintf(format, args);
          }
        } else if (!isNaN(value)) {
          variables[varName] = parseFloat(value) || 0;
        } else if (value.startsWith('"') && value.endsWith('"')) {
          variables[varName] = value.slice(1, -1);
        } else {
          variables[varName] = getValue(value);
        }
      }
      return;
    }

    if (stmt.startsWith('return')) {
      if (currentFunction === 'main') {
        const retMatch = stmt.match(/return\s+(\d+)\s*;?/);
        if (retMatch) {
          return parseInt(retMatch[1]);
        }
      }
    }
  };

  let inMain = false;
  let braceCount = 0;
  let mainBody = [];

  for (const line of lines) {
    const trimmed = line.trim();
    
    if (trimmed.includes('int main()') || trimmed.includes('void main()')) {
      inMain = true;
      continue;
    }

    if (inMain) {
      braceCount += (trimmed.match(/{/g) || []).length;
      braceCount -= (trimmed.match(/}/g) || []).length;
      
      if (braceCount > 0 || trimmed.includes('{')) {
        mainBody.push(trimmed);
      }
      
      if (braceCount <= 0 && mainBody.length > 0) {
        break;
      }
    }
  }

  for (const stmt of mainBody) {
    if (stmt.includes('{') || stmt.includes('}')) continue;
    await executeStatement(stmt);
  }

  return output;
}
