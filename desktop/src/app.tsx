import type { ReactNode } from "react";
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
import StudentFeedbackPage from "./pages/studentfeedbackpage";
import AISettingPage from "./pages/aisettingpage";
import Layout from "./component/layout";
import ClassPage from "./pages/classpage";
import Chatbot from "./pages/chatbot";
import { getToken } from "./lib/api";

function RequireAuth({ children }: { children: ReactNode }) {
  if (!getToken()) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />

        <Route
          element={
            <RequireAuth>
              <Layout />
            </RequireAuth>
          }
        >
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
          <Route
            path="/feedback"
            element={<StudentFeedbackPage />}
          />
          <Route path="/chatbot" element={<Chatbot />} />
          <Route path="/ai-setting" element={<AISettingPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
