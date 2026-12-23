import { Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import { AdminRoute, ProtectedRoute } from "./components/ProtectedRoute";
import Catalog from "./pages/Catalog";
import Live, { LiveClassRedirect } from "./pages/Live";
import FreeLessonPage from "./pages/FreeLessonPage";
import CourseDetail from "./pages/CourseDetail";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import Dashboard from "./pages/Dashboard";
import Profile from "./pages/Profile";
import Checkout from "./pages/Checkout";
import PayReturn from "./pages/PayReturn";
import Player from "./pages/Player";
import AdminCourses from "./pages/admin/AdminCourses";
import CourseCreate from "./pages/admin/CourseCreate";
import CourseEditor from "./pages/admin/CourseEditor";
import LessonEditor from "./pages/admin/LessonEditor";
import AdminLive from "./pages/admin/AdminLive";
import AdminFree from "./pages/admin/AdminFree";
import LiveClassEditor from "./pages/admin/LiveClassEditor";
import NotFound from "./pages/NotFound";

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Catalog />} />
        <Route path="course/:courseId" element={<CourseDetail />} />
        <Route path="live" element={<Live />} />
        <Route path="live/:classId" element={<LiveClassRedirect />} />
        <Route path="cashar/:lessonId?" element={<FreeLessonPage />} />
        <Route path="login" element={<Login />} />
        <Route path="signup" element={<Signup />} />
        <Route path="forgot-password" element={<ForgotPassword />} />
        <Route path="reset-password" element={<ResetPassword />} />

        <Route element={<ProtectedRoute />}>
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="profile" element={<Profile />} />
          <Route path="checkout/:courseId" element={<Checkout />} />
          <Route path="pay/return" element={<PayReturn />} />
          <Route path="learn/:courseId/:lessonId?" element={<Player />} />
        </Route>

        <Route element={<AdminRoute />}>
          <Route path="admin" element={<AdminCourses />} />
          <Route path="admin/courses/new" element={<CourseCreate />} />
          <Route path="admin/courses/:courseId" element={<CourseEditor />} />
          <Route
            path="admin/courses/:courseId/lessons/:lessonId"
            element={<LessonEditor />}
          />
          <Route path="admin/cashar" element={<AdminFree />} />
          <Route path="admin/live" element={<AdminLive />} />
          <Route path="admin/live/:classId" element={<LiveClassEditor />} />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
