import React, { useState, useRef, useEffect } from 'react';

/**
 * IOConsole - Compact Input/Output console for tracer
 * Appears below the code panel
 */
export default function IOConsole({ currentStep, onInputSubmit }) {
  const [inputValue, setInputValue] = useState('');
  const inputRef = useRef(null);
  
  let output = '';
  let isWaitingForInput = false;
  
  if (currentStep?.output) {
    output = currentStep.output;
  }
  
  if (currentStep?.waitingForInput || currentStep?.event === 'input_requested') {
    isWaitingForInput = true;
  }
  
  const canSubmitInput = typeof onInputSubmit === "function";
  
  const handleSubmit = (e) => {
    e.preventDefault();
    if (inputValue.trim()) {
      if (canSubmitInput) {
        onInputSubmit(inputValue);
      }
      setInputValue('');
    }
  };
  
  return (
    <div style={styles.wrapper}>
      {/* Header */}
      <div style={styles.header}>
        <span style={styles.icon}>{'>_'}</span>
        <span style={styles.title}>Program Output</span>
      </div>
      
      {/* Output display */}
      <div style={styles.outputArea}>
        {output ? (
          <div style={styles.outputLine}>{output}</div>
        ) : (
          <div style={styles.emptyText}>
            Output will appear here when you step through the code...
          </div>
        )}
      </div>
      
      {/* Input field (for stdin) */}
      <form onSubmit={handleSubmit} style={styles.inputRow}>
        <span style={styles.promptSymbol}>&gt;</span>
        <input
          ref={inputRef}
          type="text"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          style={styles.input}
          placeholder={
            isWaitingForInput
              ? "Type input and press Enter..."
              : "Add tracer input and press Enter..."
          }
          disabled={!canSubmitInput}
        />
      </form>
    </div>
  );
}

const styles = {
  wrapper: {
    backgroundColor: '#050309',
    borderTop: '1px solid rgba(168, 85, 247, 0.3)',
    display: 'flex',
    flexDirection: 'column',
    minHeight: '120px',
    maxHeight: '160px',
    flexShrink: 0,
  },
  
  header: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    padding: '8px 12px',
    backgroundColor: '#0a0612',
    borderBottom: '1px solid rgba(168, 85, 247, 0.2)',
  },
  
  icon: {
    color: '#4ade80',
    fontSize: '12px',
    fontFamily: 'monospace',
    fontWeight: 'bold',
  },
  
  title: {
    fontSize: '11px',
    fontWeight: 600,
    color: '#e2e8f0',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  },
  
  outputArea: {
    flex: 1,
    padding: '10px 12px',
    overflow: 'auto',
    backgroundColor: '#030208',
  },
  
  outputLine: {
    fontFamily: "Consolas, 'Courier New', monospace",
    fontSize: '12px',
    color: '#4ade80',
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-all',
  },
  
  emptyText: {
    fontFamily: 'monospace',
    fontSize: '11px',
    color: '#4c3f6d',
    fontStyle: 'italic',
  },
  
  inputRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    padding: '8px 12px',
    backgroundColor: '#0a0612',
    borderTop: '1px solid rgba(168, 85, 247, 0.2)',
  },
  
  promptSymbol: {
    color: '#60a5fa',
    fontSize: '13px',
    fontFamily: 'monospace',
    fontWeight: 'bold',
  },
  
  input: {
    flex: 1,
    padding: '6px 10px',
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    border: '1px solid rgba(96, 165, 250, 0.3)',
    borderRadius: '4px',
    color: '#e2e8f0',
    fontSize: '12px',
    fontFamily: 'monospace',
    outline: 'none',
  },
};
