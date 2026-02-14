require("dotenv").config();

const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");

const app = express();

app.use(cors());
app.use(express.json());

/* =========================
   MongoDB Connection
========================= */
mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log("✅ MongoDB connected"))
  .catch((err) => console.error("❌ Mongo error:", err));

/* =========================
   Routes
========================= */
const bookingRoutes = require("./routes/bookings");
app.use("/api/bookings", bookingRoutes);

const paymentRoutes = require("./routes/payments");
app.use("/api/payments", paymentRoutes);

/* =========================
   Health Check
========================= */
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", message: "Backend running 🚀" });
});

const PORT = process.env.PORT || 4000;

app.listen(PORT, () => {
  console.log(`🚀 Backend running on port ${PORT}`);
});
