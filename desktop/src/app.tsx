import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
} from "react-router-dom";

import LoginPage from "./pages/loginpage";
import DashboardPage from "./pages/dashboard";
import ClassDetailPage from "./pages/classdetailpage";
import StudentDetailPage from "./pages/studentdetailpage";
import LecturerFeedbackPage from "./pages/lecturerfeedbackpage";
import GradingPage from "./pages/gradingpage";
import AISettingPage from "./pages/aisettingpage";
import Layout from "./component/layout";
import ClassPage from "./pages/classpage";
import Chatbot from "./pages/chatbot";
import ForgotPasswordPage from "./pages/forgotpasswordpage";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />

        <Route element={<Layout />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/classes" element={<ClassPage />} />
          <Route
            path="/classes/:classId"
            element={<ClassDetailPage />}
          />
          <Route
            path="/classes/:classId/students/:studentId"
            element={<StudentDetailPage />}
          />
          <Route path="/grading" element={<GradingPage />} />
          <Route
            path="/classes/:classId/students/:studentId/feedback"
            element={<LecturerFeedbackPage />}
          />
          <Route path="/chatbot" element={<Chatbot />} />
          <Route path="/ai-setting" element={<AISettingPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  );
}