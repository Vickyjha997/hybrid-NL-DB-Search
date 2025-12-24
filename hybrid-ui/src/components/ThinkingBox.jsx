import { useState, useEffect } from "react";

export default function ThinkingBox({ thoughts, analysis, isStreaming = false }) {
  // Auto-expand during streaming so user can see thoughts incrementally
  const [isExpanded, setIsExpanded] = useState(isStreaming);
  
  // Auto-expand when streaming starts
  useEffect(() => {
    if (isStreaming) {
      setIsExpanded(true);
    }
  }, [isStreaming]);

  // Only show if there's actual content
  const hasContent = thoughts || 
    (analysis && (
      analysis.analysis || 
      analysis.assumptions?.length > 0 || 
      analysis.corrections?.length > 0 || 
      analysis.rephrasedQuestion || 
      analysis.queryPlan || 
      analysis.sqlGeneration
    ));

  // #region agent log
  useEffect(() => {
    fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'ThinkingBox.jsx:24',message:'ThinkingBox render check',data:{hasContent,thoughtsLength:thoughts?.length||0,hasAnalysis:!!analysis,isStreaming,willRender:hasContent},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'B'})}).catch(()=>{});
  }, [hasContent, thoughts, analysis, isStreaming]);
  // #endregion

  if (!hasContent) {
    // #region agent log
    fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'ThinkingBox.jsx:32',message:'ThinkingBox returning null - no content',data:{thoughtsLength:thoughts?.length||0,hasAnalysis:!!analysis,isStreaming},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'B'})}).catch(()=>{});
    // #endregion
    return null;
  }

  return (
    <div
      style={{
        background: "#f8f9fa",
        border: "2px solid #e0e0e0",
        borderRadius: "12px",
        padding: "20px",
        marginTop: "20px",
        marginBottom: "20px",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          cursor: "pointer",
          marginBottom: isExpanded ? "20px" : "0",
        }}
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <h4 style={{ margin: 0, color: "#1976d2", fontSize: "20px", fontWeight: "600" }}>
          🤔 Thinking Process {isStreaming && <span style={{ fontSize: "14px", color: "#666", fontWeight: "normal" }}>(streaming...)</span>}
        </h4>
        <span style={{ fontSize: "24px", color: "#666" }}>
          {isExpanded ? "▼" : "▶"}
        </span>
      </div>

      {isExpanded && (
        <div style={{ marginTop: "15px" }}>
          {/* Analysis Section - Only show if there are analysis fields (not just sqlGeneration) */}
          {analysis && (analysis.analysis || analysis.assumptions?.length > 0 || analysis.corrections?.length > 0 || analysis.rephrasedQuestion || analysis.queryPlan) && (
            <div style={{ marginBottom: "25px" }}>
              <h5 style={{ margin: "0 0 12px 0", color: "#333", fontSize: "16px", fontWeight: "bold" }}>
                📋 Analysis
              </h5>
              {analysis.analysis && (
                <div style={{ 
                  background: "white", 
                  padding: "15px", 
                  borderRadius: "8px",
                  fontSize: "15px",
                  color: "#555",
                  lineHeight: "1.7"
                }}>
                  {analysis.analysis}
                </div>
              )}

              {/* Assumptions */}
              {analysis.assumptions && analysis.assumptions.length > 0 && (
                <div style={{ marginTop: "18px" }}>
                  <h6 style={{ margin: "0 0 10px 0", color: "#666", fontSize: "15px", fontWeight: "bold" }}>
                    💭 Assumptions:
                  </h6>
                  <ul style={{ margin: 0, paddingLeft: "25px", fontSize: "14px", color: "#555", lineHeight: "1.8" }}>
                    {analysis.assumptions.map((assumption, idx) => (
                      <li key={idx} style={{ marginBottom: "8px" }}>{assumption}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Corrections */}
              {analysis.corrections && analysis.corrections.length > 0 && (
                <div style={{ marginTop: "18px" }}>
                  <h6 style={{ margin: "0 0 10px 0", color: "#666", fontSize: "15px", fontWeight: "bold" }}>
                    ✏️ Corrections:
                  </h6>
                  <ul style={{ margin: 0, paddingLeft: "25px", fontSize: "14px", color: "#555", lineHeight: "1.8" }}>
                    {analysis.corrections.map((correction, idx) => (
                      <li key={idx} style={{ marginBottom: "8px" }}>
                        <span style={{ textDecoration: "line-through", color: "#999" }}>
                          {correction.original}
                        </span>
                        {" → "}
                        <span style={{ color: "#1976d2", fontWeight: "bold" }}>
                          {correction.corrected}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Rephrased Question */}
              {analysis.rephrasedQuestion && (
                <div style={{ marginTop: "18px" }}>
                  <h6 style={{ margin: "0 0 10px 0", color: "#666", fontSize: "15px", fontWeight: "bold" }}>
                    🔄 Rephrased Question:
                  </h6>
                  <div style={{ 
                    background: "white", 
                    padding: "15px", 
                    borderRadius: "8px",
                    fontSize: "15px",
                    color: "#1976d2",
                    fontStyle: "italic",
                    lineHeight: "1.7"
                  }}>
                    {analysis.rephrasedQuestion}
                  </div>
                </div>
              )}

              {/* Query Plan */}
              {analysis.queryPlan && (
                <div style={{ marginTop: "18px" }}>
                  <h6 style={{ margin: "0 0 10px 0", color: "#666", fontSize: "15px", fontWeight: "bold" }}>
                    🗺️ Query Plan:
                  </h6>
                  <div style={{ 
                    background: "white", 
                    padding: "15px", 
                    borderRadius: "8px",
                    fontSize: "14px",
                    color: "#555",
                    lineHeight: "1.7"
                  }}>
                    {analysis.queryPlan}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Raw Thoughts */}
          {thoughts && (
            <div>
              <h5 style={{ margin: "0 0 12px 0", color: "#333", fontSize: "16px", fontWeight: "bold" }}>
                🧠 Internal Reasoning:
              </h5>
              <div style={{ 
                background: "white", 
                padding: "18px", 
                borderRadius: "8px",
                fontSize: "14px",
                color: "#444",
                lineHeight: "1.7",
                maxHeight: "400px",
                overflowY: "auto",
                fontFamily: "monospace",
                whiteSpace: "pre-wrap"
              }}>
                {thoughts || "Processing..."}
              </div>
            </div>
          )}

          {/* SQL Generation Thoughts */}
          {analysis?.sqlGeneration && (
            <div style={{ marginTop: "20px" }}>
              <h5 style={{ margin: "0 0 12px 0", color: "#333", fontSize: "16px", fontWeight: "bold" }}>
                💻 SQL Generation Thoughts:
              </h5>
              <div style={{ 
                background: "white", 
                padding: "18px", 
                borderRadius: "8px",
                fontSize: "14px",
                color: "#444",
                lineHeight: "1.7",
                maxHeight: "400px",
                overflowY: "auto",
                fontFamily: "monospace",
                whiteSpace: "pre-wrap"
              }}>
                {analysis.sqlGeneration}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

