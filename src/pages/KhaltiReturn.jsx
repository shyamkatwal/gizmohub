import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";

export default function KhaltiReturn() {
  const [searchParams] = useSearchParams();
  const [status, setStatus] = useState("verifying");
  const [message, setMessage] = useState(
    "Please wait while we verify your payment...",
  );

  const verificationStarted = useRef(false);

  useEffect(() => {
    if (verificationStarted.current) return;

    verificationStarted.current = true;

    const verifyPayment = async () => {
      const pidx = searchParams.get("pidx");

      if (!pidx) {
        setStatus("failed");
        setMessage("Payment reference is missing.");
        return;
      }

      try {
        const { data, error } = await supabase.functions.invoke(
          "khalti-verify",
          {
            body: { pidx },
          },
        );

        if (error) {
          throw error;
        }

        if (data?.success && data?.status === "Completed") {
          setStatus("success");
          setMessage("Your Khalti payment was verified successfully!");
        } else {
          setStatus("failed");
          setMessage(
            data?.message || data?.error || "Payment could not be verified.",
          );
        }
      } catch (error) {
        console.error("Khalti verification error:", error);

        setStatus("failed");
        setMessage(
          "We couldn't verify your payment. Please contact support before trying to pay again.",
        );
      }
    };

    verifyPayment();
  }, [searchParams]);

  return (
    <div className="min-h-[70vh] flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-xl bg-white p-8 text-center shadow-md">
        {status === "verifying" && (
          <>
            <div className="mx-auto mb-5 h-12 w-12 animate-spin rounded-full border-4 border-gray-200 border-t-blue-600" />
            <h1 className="mb-3 text-2xl font-bold">Verifying Payment</h1>
          </>
        )}

        {status === "success" && (
          <>
            <div className="mb-5 text-5xl text-green-600">✓</div>
            <h1 className="mb-3 text-2xl font-bold text-green-700">
              Payment Successful!
            </h1>
          </>
        )}

        {status === "failed" && (
          <>
            <div className="mb-5 text-5xl text-red-600">✕</div>
            <h1 className="mb-3 text-2xl font-bold text-red-700">
              Payment Not Verified
            </h1>
          </>
        )}

        <p className="mb-6 text-gray-600">{message}</p>

        {status === "success" && (
          <Link
            to="/account"
            className="inline-block rounded-lg bg-blue-600 px-6 py-3 font-semibold text-white hover:bg-blue-700"
          >
            View My Account
          </Link>
        )}

        {status === "failed" && (
          <Link
            to="/account"
            className="inline-block rounded-lg bg-gray-800 px-6 py-3 font-semibold text-white hover:bg-gray-900"
          >
            View My Account
          </Link>
        )}
      </div>
    </div>
  );
}
