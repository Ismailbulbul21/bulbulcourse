import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuthStore } from "../stores/authStore";
import Logo from "./Logo";

export default function Layout() {
  const { user, profile, isAdmin, signOut } = useAuthStore();
  const navigate = useNavigate();

  async function handleSignOut() {
    await signOut();
    navigate("/");
  }

  return (
    <div className="app">
      <header className="navbar">
        <Link to="/" className="brand">
          <Logo size={30} />
          <span className="brand-text">BulbulCourses</span>
        </Link>
        <nav className="nav-links">
          <NavLink to="/" end>
            Koorsooyinka
          </NavLink>
          {/* /live (Macallin Gaar ah) and /cashar (Cashar Bilaash) work by link only: hidden from the menu on purpose. */}
          {user && <NavLink to="/dashboard">Waxbarashadayda</NavLink>}
          {isAdmin && <NavLink to="/admin">Admin</NavLink>}
        </nav>
        <div className="nav-auth">
          {user ? (
            <>
              <Link to="/profile" className="nav-profile" title="Profile">
                {profile?.full_name || user.email}
              </Link>
              <button type="button" className="btn btn-ghost" onClick={handleSignOut}>
                Ka bax
              </button>
            </>
          ) : (
            <>
              <Link to="/signup" className="btn btn-primary">
                <span className="bi-en">Sign up</span> Is diiwaangeli
              </Link>
              <Link to="/login" className="btn btn-ghost">
                <span className="bi-en">Login</span> Gal
              </Link>
            </>
          )}
        </div>
      </header>
      <main className="main">
        <Outlet />
      </main>
      <footer className="footer">
        © {new Date().getFullYear()} BulbulCourses — baro apps iyo websites, af Soomaali.
      </footer>
    </div>
  );
}
