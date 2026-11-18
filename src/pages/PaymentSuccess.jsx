import { Link } from "react-router-dom";
import { CheckCircle } from "lucide-react";
import { useCart } from "../context/CartContext";
import { useEffect } from "react";

export default function PaymentSuccess() {
  const { clearCart } = useCart();

  useEffect(() => {
    clearCart();
  }, [clearCart]);

  return (
    <main className="flex min-h-[65vh] items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-3xl bg-white p-8 text-center shadow-sm">
        <CheckCircle size={64} className="mx-auto text-green-500" />

        <h1 className="mt-5 text-3xl font-extrabold">Payment Successful!</h1>

        <p className="mt-3 text-slate-500">
          Thank you for shopping with GizmoHub. We're checking your payment
          confirmation.
        </p>

        <Link
          to="/"
          className="mt-7 inline-block rounded-full bg-violet-600 px-7 py-3 font-bold text-white hover:bg-violet-700"
        >
          Continue Shopping
        </Link>
      </div>
    </main>
  );
}
