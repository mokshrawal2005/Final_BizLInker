const express = require("express");
const Razorpay = require("razorpay");
const crypto = require("crypto");
const supabase = require("../lib/supabase");
const Order = require("../models/Order");

const router = express.Router();

/* ================================
   RAZORPAY INSTANCE
================================ */
const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

/* ================================
   1️⃣ CREATE ORDER
================================ */
router.post("/create-order", async (req, res) => {
  try {
    const { amount } = req.body;

    if (!amount) {
      return res.status(400).json({
        success: false,
        message: "Amount is required",
      });
    }

    const options = {
      amount: Math.round(amount * 100), // convert to smallest unit
      currency: "INR", // change to INR if needed
      receipt: "receipt_" + Date.now(),
    };

    const order = await razorpay.orders.create(options);

    res.json({
      success: true,
      order,
    });
  } catch (err) {
    console.error("Create order error:", err);
    res.status(500).json({
      success: false,
      message: "Failed to create Razorpay order",
    });
  }
});

/* ================================
   2️⃣ VERIFY PAYMENT
================================ */
router.post("/verify", async (req, res) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      cartItems,
      totalAmount,
      shippingAddress,
      userId,
    } = req.body;
    console.log("🔥 CART ITEMS RECEIVED FROM FRONTEND:");
    console.log(cartItems);

    // 🔐 Signature verification
    const body = razorpay_order_id + "|" + razorpay_payment_id;

    const expectedSignature = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
      .update(body.toString())
      .digest("hex");

    if (expectedSignature !== razorpay_signature) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment signature",
      });
    }

    /* =====================================
       1️⃣ INSERT INTO SUPABASE (PRIMARY DB)
    ===================================== */

    const { data: orderData, error: orderError } = await supabase
      .from("orders")
      .insert({
        user_id: userId,
        status: "paid",
        total_amount: totalAmount,
        shipping_address: shippingAddress,
      })
      .select()
      .single();

    if (orderError) {
      console.error("Supabase order insert error:", orderError);
      return res.status(500).json({
        success: false,
        message: "Failed to save order in Supabase",
      });
    }

    const orderId = orderData.id;

    /* =====================================
       2️⃣ INSERT ORDER ITEMS
    ===================================== */

    const orderItemsPayload = cartItems.map((item) => ({
      order_id: orderId,
      product_name: item.name,
      quantity: item.quantity,
      price: item.price,
    }));



    const { error: itemsError } = await supabase
      .from("order_items")
      .insert(orderItemsPayload);

    if (itemsError) {
      console.error("Supabase order_items error:", itemsError);
      return res.status(500).json({
        success: false,
        message: "Failed to save order items",
      });
    }

    /* =====================================
       3️⃣ SAVE SNAPSHOT IN MONGODB
       (Secondary DB - Never block payment)
    ===================================== */
/* =====================================
   3️⃣ SAVE SNAPSHOT IN MONGODB
===================================== */

try {
  console.log("🔥 Attempting MongoDB Save...");

  const mongoOrder = await Order.create({
    userId: userId,
    items: cartItems,
    totalAmount: totalAmount,
    shippingAddress: shippingAddress,
    razorpayOrderId: razorpay_order_id,
    razorpayPaymentId: razorpay_payment_id,
    status: "paid",
  });

  console.log("✅ MongoDB Saved Successfully:", mongoOrder._id);

} catch (mongoErr) {
  console.error("❌ MongoDB snapshot error:", mongoErr);
}


    /* =====================================
       SUCCESS RESPONSE
    ===================================== */

    res.json({
      success: true,
      message: "Payment verified & order saved",
    });
  } catch (err) {
    console.error("Verify payment error:", err);
    res.status(500).json({
      success: false,
      message: "Payment verification failed",
    });
  }
});

module.exports = router;
