import { Link } from "react-router-dom";
import { XCircle } from "lucide-react";

export default function PaymentFailed() {
  return (
    <main className="flex min-h-[65vh] items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-3xl bg-white p-8 text-center shadow-sm">
        <XCircle size={64} className="mx-auto text-red-500" />

        <h1 className="mt-5 text-3xl font-extrabold">Payment Failed</h1>

        <p className="mt-3 text-slate-500">
          Your payment could not be completed. Please try again.
        </p>

        <Link
          to="/cart"
          className="mt-7 inline-block rounded-full bg-violet-600 px-7 py-3 font-bold text-white hover:bg-violet-700"
        >
          Return to Cart
        </Link>
      </div>
    </main>
  );
}
