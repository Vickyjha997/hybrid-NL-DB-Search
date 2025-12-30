import { useState, useEffect } from "react";
import { flushSync } from "react-dom";
import SearchBox from "./SearchBox";
import AnswerBox from "./AnswerBox";
import SqlQueryBox from "./SqlQueryBox";
import ThinkingBox from "./ThinkingBox";
import { askQuestion, analyzeQuestion, getSessionId, clearSession } from "../api";

export default function FloatingWidget() {
  const [open, setOpen] = useState(true); // Open by default so search box is visible
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [sessionId, setSessionId] = useState(null);
  const [conversationHistory, setConversationHistory] = useState([]);
  
  // Confirmation workflow state
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [analysisThoughts, setAnalysisThoughts] = useState("");
  const [waitingForConfirmation, setWaitingForConfirmation] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [editedRephrasedQuestion, setEditedRephrasedQuestion] = useState("");

  // Log state changes for debugging
  useEffect(() => {
    fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'FloatingWidget.jsx:25',message:'State change - waitingForConfirmation',data:{waitingForConfirmation,analyzing,loading,isStreaming,hasAnalysisThoughts:!!analysisThoughts,analysisThoughtsLength:analysisThoughts?.length||0},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'A,D'})}).catch(()=>{});
  }, [waitingForConfirmation, analyzing, loading, isStreaming, analysisThoughts]);

  // Load session_id on mount
  useEffect(() => {
    const storedSessionId = getSessionId();
    if (storedSessionId) {
      setSessionId(storedSessionId);
    }
  }, []);

  async function handleAsk(question) {
    setCurrentQuestion(question);
    setAnalysis(null);
    setAnalysisThoughts("");
    setResult(null);
    setWaitingForConfirmation(false);
    setAnalyzing(true);
    setIsStreaming(true);

    try {
      // Step 1: Analyze question with streaming
      const stream = await analyzeQuestion(question, true);
      
      if (!stream) {
        // Fallback to non-streaming
        const analysisRes = await analyzeQuestion(question, false);
        setAnalysis(analysisRes.analysis);
        setEditedRephrasedQuestion(analysisRes.analysis?.rephrasedQuestion || question);
        if (analysisRes.session_id) {
          setSessionId(analysisRes.session_id);
        }
        setWaitingForConfirmation(true);
        setAnalyzing(false);
        setIsStreaming(false);
        return;
      }

      // Handle streaming response - using SSE format with proper buffering
      const reader = stream.getReader();
      const decoder = new TextDecoder();
      let accumulatedThoughts = "";
      let accumulatedAnswer = "";
      let finalAnalysis = null;
      let buffer = "";

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });

          // Process complete SSE messages (separated by \n\n)
          const events = buffer.split('\n\n');
          buffer = events.pop() || ''; // Keep incomplete message in buffer

          for (const event of events) {
            if (!event.trim()) continue;

            const lines = event.split('\n');
            let eventType = null;
            let eventData = null;

            for (const line of lines) {
              if (line.startsWith('event: ')) {
                eventType = line.slice(7).trim();
              } else if (line.startsWith('data: ')) {
                try {
                  eventData = JSON.parse(line.slice(6));
                } catch (e) {
                  // Parse error - ignore
                }
              }
            }

            if (eventType === 'thought' && eventData) {
              accumulatedThoughts += eventData;
              // #region agent log
              fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'FloatingWidget.jsx:96',message:'Processing analysis thought chunk',data:{newChunkLength:eventData.length,newChunkPreview:eventData.substring(0,50),accumulatedLength:accumulatedThoughts.length},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'E'})}).catch(()=>{});
              // #endregion
              // Force immediate update using flushSync
              flushSync(() => {
                setAnalysisThoughts(accumulatedThoughts);
              });
              // #region agent log
              fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'FloatingWidget.jsx:101',message:'Analysis thoughts state updated with flushSync',data:{accumulatedLength:accumulatedThoughts.length,newStateValue:accumulatedThoughts.substring(0,100)},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'C,D'})}).catch(()=>{});
              // #endregion
            } else if (eventType === 'answer' && eventData) {
              accumulatedAnswer += eventData;
            } else if (eventType === 'complete' && eventData) {
              finalAnalysis = eventData.analysis;
              // #region agent log
              fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'FloatingWidget.jsx:115',message:'Analysis complete event received',data:{hasAnalysis:!!finalAnalysis,hasThoughts:!!finalAnalysis?.thoughts,accumulatedThoughtsLength:accumulatedThoughts.length},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'A,D'})}).catch(()=>{});
              // #endregion
              setAnalysis(finalAnalysis);
              setAnalysisThoughts(finalAnalysis.thoughts || accumulatedThoughts);
              // Initialize edited rephrased question with the analysis rephrased question
              setEditedRephrasedQuestion(finalAnalysis.rephrasedQuestion || question);
              // Set waitingForConfirmation immediately when complete event arrives
              setWaitingForConfirmation(true);
              setIsStreaming(false);
              if (eventData.session_id) {
                setSessionId(eventData.session_id);
              }
            } else if (eventType === 'error' && eventData) {
              console.error("Streaming error:", eventData);
            }
          }
        }
      } finally {
        reader.releaseLock();
      }

      // If we didn't get complete analysis, try to parse accumulated answer
      if (!finalAnalysis && accumulatedAnswer) {
        try {
          const cleaned = accumulatedAnswer.replace(/```json|```/g, "").trim();
          finalAnalysis = JSON.parse(cleaned);
          setAnalysis(finalAnalysis);
          setEditedRephrasedQuestion(finalAnalysis.rephrasedQuestion || question);
        } catch (e) {
          // Use fallback
          const fallbackAnalysis = {
            analysis: "Analyzing question...",
            assumptions: [],
            corrections: [],
            rephrasedQuestion: question,
            queryPlan: "Will generate SQL query"
          };
          setAnalysis(fallbackAnalysis);
          setEditedRephrasedQuestion(question);
        }
      }

      // #region agent log
      fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'FloatingWidget.jsx:144',message:'Analysis streaming complete - setting waitingForConfirmation',data:{hasAnalysis:!!finalAnalysis,hasAccumulatedThoughts:!!accumulatedThoughts,analysisThoughtsLength:accumulatedThoughts.length,analysisKeys:finalAnalysis?Object.keys(finalAnalysis):[]},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'A,D'})}).catch(()=>{});
      // #endregion
      
      // Always set waitingForConfirmation after analysis completes, even if we don't have finalAnalysis
      // (finalAnalysis might be set from complete event, or we might need to parse accumulatedAnswer)
      setWaitingForConfirmation(true);
      setIsStreaming(false);
      // #region agent log
      fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'FloatingWidget.jsx:150',message:'State updated - waitingForConfirmation=true, isStreaming=false',data:{},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'D'})}).catch(()=>{});
      // #endregion
    } catch (error) {
      console.error("Error analyzing question:", error);
      // Fallback to non-streaming
      try {
        const analysisRes = await analyzeQuestion(question, false);
        setAnalysis(analysisRes.analysis);
        setEditedRephrasedQuestion(analysisRes.analysis?.rephrasedQuestion || question);
        if (analysisRes.session_id) {
          setSessionId(analysisRes.session_id);
        }
        setWaitingForConfirmation(true);
      } catch (fallbackError) {
        console.error("Fallback analysis also failed:", fallbackError);
        const fallbackAnalysis = {
          analysis: "Error analyzing question. Proceeding with SQL generation...",
          assumptions: [],
          corrections: [],
          rephrasedQuestion: question,
          queryPlan: "Will generate SQL query"
        };
        setAnalysis(fallbackAnalysis);
        setEditedRephrasedQuestion(question);
        setWaitingForConfirmation(true);
      }
    } finally {
      setAnalyzing(false);
      setIsStreaming(false);
    }
  }

  async function handleConfirm() {
    if (!currentQuestion) return;

    setLoading(true);
    setWaitingForConfirmation(false);
    setIsStreaming(true);
    
    // Use the edited rephrased question if available, otherwise use original question
    const questionToUse = editedRephrasedQuestion.trim() || currentQuestion;
    
    // Clear previous SQL generation thoughts to avoid duplicates
    setAnalysis(prev => {
      const { sqlGeneration, ...rest } = prev || {};
      return rest;
    });
    
    try {
      // Step 2: Generate SQL and get answer with streaming
      // Use the edited rephrased question for SQL generation
      const stream = await askQuestion(questionToUse, analysisThoughts, true);
      
      if (!stream) {
        // Fallback to non-streaming
        const res = await askQuestion(questionToUse, analysisThoughts, false);
        setResult(res);
        
        if (res.session_id) {
          setSessionId(res.session_id);
        }
        
              setConversationHistory(prev => [
                ...prev,
                { 
                  question: questionToUse, 
                  answer: res.answer, 
                  timestamp: new Date(),
                  analysis: analysis
                }
              ]);

        if (res.thoughts?.sqlGeneration) {
          setAnalysis(prev => ({
            ...prev,
            sqlGeneration: res.thoughts.sqlGeneration
          }));
        }
        setIsStreaming(false);
        setLoading(false);
        return;
      }

      // Handle streaming response
      const reader = stream.getReader();
      const decoder = new TextDecoder();
      let accumulatedSqlThoughts = "";
      let accumulatedSql = "";
      let finalResult = null;
      let buffer = "";

      // #region agent log
      fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'FloatingWidget.jsx:197',message:'Stream reader initialized',data:{hasStream:!!stream},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'C,D'})}).catch(()=>{});
      // #endregion

      try {
        while (true) {
          const { done, value } = await reader.read();
          // #region agent log
          fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'FloatingWidget.jsx:204',message:'Reader read',data:{done,valueLength:value?.length||0},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'C,D'})}).catch(()=>{});
          // #endregion
          if (done) break;

          const chunk = decoder.decode(value, { stream: true });
          buffer += chunk;
          
          // #region agent log
          fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'FloatingWidget.jsx:211',message:'Chunk decoded',data:{chunkLength:chunk.length,bufferLength:buffer.length,chunkPreview:chunk.substring(0,100)},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'C,D'})}).catch(()=>{});
          // #endregion

          // Process complete SSE messages (separated by \n\n)
          const events = buffer.split('\n\n');
          buffer = events.pop() || ''; // Keep incomplete message in buffer

          for (const event of events) {
            if (!event.trim()) continue;
            
            const lines = event.split('\n');
            let eventType = null;
            let eventData = null;

            for (const line of lines) {
              if (line.startsWith('event: ')) {
                eventType = line.slice(7).trim();
              } else if (line.startsWith('data: ')) {
                try {
                  eventData = JSON.parse(line.slice(6));
                } catch (e) {
                  // #region agent log
                  fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'FloatingWidget.jsx:230',message:'Parse error',data:{error:e.message,line:line.substring(0,100)},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'D'})}).catch(()=>{});
                  // #endregion
                }
              }
            }

            // #region agent log
            fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'FloatingWidget.jsx:237',message:'Event parsed',data:{eventType,hasData:!!eventData,dataType:typeof eventData,dataLength:typeof eventData==='string'?eventData.length:0},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'C,D'})}).catch(()=>{});
            // #endregion

            if (eventType === 'sqlThought' && eventData) {
              accumulatedSqlThoughts += eventData;
              // #region agent log
              fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'FloatingWidget.jsx:253',message:'Processing sqlThought chunk',data:{newChunkLength:eventData.length,newChunkPreview:eventData.substring(0,50),accumulatedLength:accumulatedSqlThoughts.length},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'E'})}).catch(()=>{});
              // #endregion
              // Force immediate update using flushSync to show chunks incrementally
              flushSync(() => {
                setAnalysis(prev => ({
                  ...prev,
                  sqlGeneration: accumulatedSqlThoughts
                }));
              });
              // #region agent log
              fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'FloatingWidget.jsx:262',message:'State updated with flushSync',data:{accumulatedLength:accumulatedSqlThoughts.length},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'E'})}).catch(()=>{});
              // #endregion
            } else if (eventType === 'sqlChunk' && eventData) {
              accumulatedSql += eventData;
            } else if (eventType === 'status' && eventData) {
              console.log("Status:", eventData);
            } else if (eventType === 'complete' && eventData) {
              finalResult = eventData;
              setResult({
                sql: eventData.sql || eventData.refinedSQL,
                answer: eventData.answer,
                session_id: eventData.session_id,
                thoughts: eventData.thoughts
              });
              
              if (eventData.session_id) {
                setSessionId(eventData.session_id);
              }
              
              setConversationHistory(prev => [
                ...prev,
                { 
                  question: questionToUse, 
                  answer: eventData.answer, 
                  timestamp: new Date(),
                  analysis: analysis
                }
              ]);

              if (eventData.thoughts?.sqlGeneration) {
                setAnalysis(prev => ({
                  ...prev,
                  sqlGeneration: eventData.thoughts.sqlGeneration
                }));
              }
            } else if (eventType === 'error' && eventData) {
              console.error("Streaming error:", eventData);
              setResult({ answer: "Sorry, an error occurred. Please try again." });
            }
          }
        }
      } finally {
        reader.releaseLock();
      }

      // If we didn't get complete result, try to construct it
      if (!finalResult && accumulatedSql) {
        // This shouldn't happen, but handle it gracefully
        console.warn("Stream ended without complete result");
      }
    } catch (error) {
      console.error("Error asking question:", error);
      setResult({ answer: "Sorry, an error occurred. Please try again." });
    } finally {
      setLoading(false);
      setIsStreaming(false);
    }
  }

  function handleCancel() {
    setCurrentQuestion(null);
    setAnalysis(null);
    setAnalysisThoughts("");
    setEditedRephrasedQuestion("");
    setWaitingForConfirmation(false);
    setResult(null);
    setAnalyzing(false);
  }

  function handleClearSession() {
    clearSession();
    setSessionId(null);
    setConversationHistory([]);
    setResult(null);
  }

  return (
    <>
      {/* Backdrop */}
      {open && (
        <div
          onClick={() => setOpen(false)}
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "rgba(0, 0, 0, 0.5)",
            zIndex: 999,
            animation: "fadeIn 0.3s ease",
          }}
        />
      )}

      {/* Floating Button */}
      {!open && (
        <button
          onClick={() => setOpen(true)}
          style={{
            position: "fixed",
            bottom: "20px",
            right: "20px",
            padding: "15px 20px",
            borderRadius: "50%",
            background: "#1976d2",
            color: "white",
            fontSize: "22px",
            border: "none",
            cursor: "pointer",
            boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
            zIndex: 998,
          }}
        >
          🔍
        </button>
      )}

      {/* Floating Panel */}
      {open && (
        <div
          style={{
            position: "fixed",
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -50%)",
            width: "min(90vw, 1200px)",
            height: "min(90vh, 900px)",
            maxWidth: "1200px",
            maxHeight: "900px",
            background: "#fff",
            borderRadius: "16px",
            boxShadow: "0 8px 32px rgba(0,0,0,0.3)",
            padding: "30px",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            animation: "fadeIn 0.3s ease",
            zIndex: 1000,
          }}
        >
          {/* Header */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px", paddingBottom: "15px", borderBottom: "2px solid #e0e0e0" }}>
            <div>
              <h2 style={{ margin: 0, fontSize: "28px", fontWeight: "600", color: "#1976d2" }}>Smart Search</h2>
              {sessionId && (
                <div style={{ fontSize: "13px", color: "#666", marginTop: "6px" }}>
                  Session: {sessionId.substring(0, 8)}...
                  {conversationHistory.length > 0 && (
                    <span style={{ marginLeft: "12px" }}>
                      ({conversationHistory.length} {conversationHistory.length === 1 ? 'message' : 'messages'})
                    </span>
                  )}
                </div>
              )}
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              {sessionId && (
                <button
                  onClick={handleClearSession}
                  title="Start new session"
                  style={{
                    border: "none",
                    background: "#f5f5f5",
                    fontSize: "12px",
                    padding: "4px 8px",
                    borderRadius: "4px",
                    cursor: "pointer",
                  }}
                >
                  🗑️
                </button>
              )}
              <button
                onClick={() => setOpen(false)}
                style={{
                  border: "none",
                  background: "grey",
                  fontSize: "22px",
                  cursor: "pointer",
                }}
              >
                ✖
              </button>
            </div>
          </div>

          {/* Search Input */}
          <SearchBox 
            onAsk={handleAsk} 
            disabled={analyzing || loading || waitingForConfirmation}
          />

          <div
            style={{
              overflowY: "auto",
              paddingRight: "10px",
              marginTop: "20px",
              flexGrow: 1,
              minHeight: 0,
            }}
          >
            {/* Show "Thinking..." when analysis starts but no thoughts yet */}
            {analyzing && !analysisThoughts && !analysis && (
              <div style={{ textAlign: "center", padding: "40px", color: "#666" }}>
                <div style={{ fontSize: "18px", marginBottom: "10px" }}>
                  🤔 Thinking...
                </div>
                <div style={{ fontSize: "14px", color: "#999" }}>
                  Analyzing your question...
                </div>
              </div>
            )}

            {/* Show loading message only when NOT analyzing (to not hide ThinkingBox) */}
            {loading && !analyzing && (
              <div style={{ textAlign: "center", padding: "40px", color: "#666" }}>
                <div style={{ fontSize: "18px", marginBottom: "10px" }}>
                  ⚙️ Generating answer...
                </div>
              </div>
            )}

            {/* Conversation History */}
            {conversationHistory.length > 0 && !loading && !analyzing && (
              <div style={{ marginBottom: "15px" }}>
                <details style={{ fontSize: "13px" }}>
                  <summary style={{ cursor: "pointer", color: "#666", marginBottom: "10px" }}>
                    Conversation History ({conversationHistory.length})
                  </summary>
                  <div style={{ maxHeight: "200px", overflowY: "auto", borderTop: "1px solid #eee", paddingTop: "10px" }}>
                    {conversationHistory.slice().reverse().map((item, idx) => (
                      <div key={idx} style={{ marginBottom: "15px", paddingBottom: "15px", borderBottom: "1px solid #f0f0f0" }}>
                        <div style={{ fontWeight: "bold", color: "#1976d2", marginBottom: "5px" }}>
                          Q: {item.question}
                        </div>
                        <div style={{ color: "#333", fontSize: "12px", whiteSpace: "pre-line" }}>
                          {item.answer.substring(0, 150)}{item.answer.length > 150 ? "..." : ""}
                        </div>
                      </div>
                    ))}
                  </div>
                </details>
              </div>
            )}

            {/* Analysis/Thinking Display - Show during analysis streaming AND confirmation phase */}
            {/* Show ThinkingBox during analysis phase (analyzing=true) or confirmation phase (waitingForConfirmation=true) */}
            {((analyzing && !loading) || (waitingForConfirmation && !loading)) && (analysisThoughts || analysis) && (
              <>
                <ThinkingBox 
                  thoughts={analysisThoughts} 
                  analysis={analysis}
                  isStreaming={isStreaming || analyzing}
                />
                
                {/* Rephrased Question Editor and Confirmation Buttons - Only show when waiting for confirmation AND not loading */}
                {waitingForConfirmation && !loading && (
                  <div style={{ 
                    marginTop: "20px",
                    padding: "20px",
                    background: "#f0f7ff",
                    borderRadius: "10px",
                    border: "2px solid #b3d9ff"
                  }}>
                    {/* Editable Rephrased Question */}
                    {analysis?.rephrasedQuestion && (
                      <div style={{ marginBottom: "20px" }}>
                        <label style={{ 
                          display: "block", 
                          marginBottom: "10px", 
                          fontSize: "15px", 
                          fontWeight: "bold",
                          color: "#333"
                        }}>
                          🔄 Rephrased Question (Editable):
                        </label>
                        <textarea
                          value={editedRephrasedQuestion}
                          onChange={(e) => setEditedRephrasedQuestion(e.target.value)}
                          style={{
                            width: "100%",
                            minHeight: "80px",
                            padding: "12px",
                            fontSize: "15px",
                            border: "2px solid #b3d9ff",
                            borderRadius: "8px",
                            fontFamily: "inherit",
                            resize: "vertical",
                            lineHeight: "1.6",
                            color: "#1976d2",
                            background: "white"
                          }}
                          placeholder="Edit the rephrased question here..."
                        />
                        <div style={{ 
                          marginTop: "8px", 
                          fontSize: "12px", 
                          color: "#666",
                          fontStyle: "italic"
                        }}>
                          You can edit this question before confirming to generate SQL.
                        </div>
                      </div>
                    )}
                    
                    {/* Confirmation Buttons */}
                    <div style={{ 
                      display: "flex", 
                      gap: "12px"
                    }}>
                      <button
                        onClick={handleConfirm}
                        style={{
                          flex: 1,
                          padding: "14px 24px",
                          background: "#1976d2",
                          color: "white",
                          border: "none",
                          borderRadius: "8px",
                          cursor: "pointer",
                          fontSize: "16px",
                          fontWeight: "bold",
                          transition: "background-color 0.2s"
                        }}
                        onMouseEnter={(e) => e.target.style.background = "#1565c0"}
                        onMouseLeave={(e) => e.target.style.background = "#1976d2"}
                      >
                        ✓ Confirm SQL
                      </button>
                      <button
                        onClick={handleCancel}
                        style={{
                          flex: 1,
                          padding: "14px 24px",
                          background: "#f5f5f5",
                          color: "#666",
                          border: "2px solid #ddd",
                          borderRadius: "8px",
                          cursor: "pointer",
                          fontSize: "16px",
                          transition: "background-color 0.2s"
                        }}
                        onMouseEnter={(e) => e.target.style.background = "#e0e0e0"}
                        onMouseLeave={(e) => e.target.style.background = "#f5f5f5"}
                      >
                        ✕ Cancel
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}

            {/* SQL Generation Streaming - Show SQL thoughts during SQL generation */}
            {loading && !analyzing && analysis?.sqlGeneration && (
              <ThinkingBox 
                thoughts="" 
                analysis={{ sqlGeneration: analysis.sqlGeneration }}
                isStreaming={isStreaming || loading}
              />
            )}

            {/* Final Results - Only show SQL generation thoughts, not analysis thoughts again */}
            {result && !waitingForConfirmation && !loading && (
              <>
                {/* Only show thinking box if there are SQL generation thoughts */}
                {analysis?.sqlGeneration && (
                  <ThinkingBox 
                    thoughts="" 
                    analysis={{ sqlGeneration: analysis.sqlGeneration }}
                    isStreaming={false}
                  />
                )}
                <AnswerBox answer={result.answer} />
                <SqlQueryBox sql={result.refinedSQL ?? result.sql} />
              </>
            )}
          </div>

          {/* CSS Animation */}
          <style>
            {`
              @keyframes fadeIn {
                from {opacity: 0; transform: translateY(10px);}
                to   {opacity: 1; transform: translateY(0);}
              }
            `}
          </style>
        </div>
      )}
    </>
  );
}
