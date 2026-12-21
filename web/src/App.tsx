import { lazy, Suspense } from "react";
import { Link, Navigate, Route, Routes } from "react-router-dom";
import { Button, Center, Loader } from "@mantine/core";
import { IconMapOff } from "@tabler/icons-react";
import { EmptyBlock } from "./components/ui";
import { useAuth } from "./auth";
import Layout from "./components/Layout";
import Login from "./pages/Login";
// Pages load on demand so the sign-in screen stays small.
const Dashboard = lazy(() => import("./pages/Dashboard"));
const RegisterList = lazy(() => import("./pages/RegisterList"));
const RecordForm = lazy(() => import("./pages/RecordForm"));
const RecordDetail = lazy(() => import("./pages/RecordDetail"));
const BulkUpload = lazy(() => import("./pages/BulkUpload"));
const Users = lazy(() => import("./pages/Users"));
const AuditLog = lazy(() => import("./pages/AuditLog"));
const Organisations = lazy(() => import("./pages/Organisations"));
const Account = lazy(() => import("./pages/Account"));
const OrgProfile = lazy(() => import("./pages/OrgProfile"));
const Assessments = lazy(() => import("./pages/Assessments"));
const Assessment = lazy(() => import("./pages/Assessment"));

export default function App() {
  const { user, loading, orgId } = useAuth();
  if (loading)
    return (
      <Center h="100vh">
        <Loader size="sm" />
      </Center>
    );
  if (!user)
    return (
      <Routes>
        <Route path="*" element={<Login />} />
      </Routes>
    );
  const needsOrg = user.role === "PLATFORM_ADMIN" && !orgId;
  return (
    <Layout>
      <Suspense
        fallback={
          <Center py={120}>
            <Loader size="sm" />
          </Center>
        }
      >
        <Routes>
          <Route path="/login" element={<Navigate to="/" replace />} />
          <Route path="/" element={needsOrg ? <Navigate to="/admin/organisations" replace /> : <Dashboard />} />
          <Route path="/assessments" element={<Assessments />} />
          <Route path="/assessments/:id" element={<Assessment />} />
          <Route path="/r/:key" element={<RegisterList />} />
          <Route path="/r/:key/new" element={<RecordForm />} />
          <Route path="/r/:key/upload" element={<BulkUpload />} />
          <Route path="/r/:key/:id" element={<RecordDetail />} />
          <Route path="/r/:key/:id/edit" element={<RecordForm />} />
          <Route path="/admin/users" element={<Users />} />
          <Route path="/admin/audit" element={<AuditLog />} />
          <Route path="/admin/organisations" element={<Organisations />} />
          <Route path="/admin/profile" element={<OrgProfile />} />
          <Route path="/account" element={<Account />} />
          <Route
            path="*"
            element={<EmptyBlock icon={IconMapOff} title="Page not found" description="The page you asked for does not exist or has moved." action={<Button component={Link} to="/">Go to the overview</Button>} />}
          />
        </Routes>
      </Suspense>
    </Layout>
  );
}
