style={{
              padding: "8px 6px",
              borderRadius: 6,
              border: sendTarget === "owner" ? "2px solid #2563eb" : "1px solid #d1d5db",
              background: sendTarget === "owner" ? "#eff6ff" : "#fff",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Owner
          </button>
          <button
            type="button"
            onClick={() => setSendTarget("saved_customer")}
            style={{
              padding: "8px 6px",
              borderRadius: 6,
              border: sendTarget === "saved_customer" ? "2px solid #2563eb" : "1px solid #d1d5db",
              background: sendTarget === "saved_customer" ? "#eff6ff" : "#fff",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Saved Customer
          </button>
        </div>

        <button
          type="button"
          disabled={isSending}
          onClick={handleCompleteAndSendPdf}
          style={{
            width: "100%",
            background: "#2563eb",
            color: "#fff",
            border: "none",
            borderRadius: 8,
            padding: "12px 14px",
            fontWeight: 700,
            fontSize: 15,
            cursor: "pointer",
          }}
        >
          {isSending ? "Generating PDF & Sending..." : "Complete Checkout & Send PDF"}
        </button>

        {statusMessage && (
          <div style={{ marginTop: 10, fontSize: 13, color: "#1f2937", fontWeight: 600 }} dir="rtl">
            {statusMessage}
          </div>
        )}
      </div>
    </div>
  );
}
