import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './lib/auth.jsx';
import Layout from './components/Layout.jsx';
import { Loading } from './components/ui.jsx';
import Login from './pages/Login.jsx';
import ChangePassword from './pages/ChangePassword.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Locations from './pages/Locations.jsx';
import LocationDetail from './pages/LocationDetail.jsx';
import Items from './pages/Items.jsx';
import Stock from './pages/Stock.jsx';
import Transfers from './pages/Transfers.jsx';
import Receipts from './pages/Receipts.jsx';
import Cash from './pages/Cash.jsx';
import Workers from './pages/Workers.jsx';
import Reports from './pages/Reports.jsx';
import Users from './pages/Users.jsx';
import Audit from './pages/Audit.jsx';
import Profile from './pages/Profile.jsx';
import Settings from './pages/Settings.jsx';

export default function App() {
  const { loading, user, can } = useAuth();
  if (loading) return <div className="center-screen"><Loading /></div>;
  if (!user) return <Login />;
  if (user.must_change_password) return <ChangePassword forced />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="locations" element={<Locations />} />
        <Route path="locations/:id" element={<LocationDetail />} />
        {can.stock && <Route path="stock" element={<Stock />} />}
        {can.stock && <Route path="transfers" element={<Transfers />} />}
        <Route path="receipts" element={<Receipts />} />
        <Route path="cash" element={<Cash />} />
        <Route path="workers" element={<Workers />} />
        <Route path="reports" element={<Reports />} />
        {can.admin && can.stock && <Route path="items" element={<Items />} />}
        {can.super && <Route path="users" element={<Users />} />}
        {can.super && <Route path="audit" element={<Audit />} />}
        {can.super && <Route path="settings" element={<Settings />} />}
        <Route path="profile" element={<Profile />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
