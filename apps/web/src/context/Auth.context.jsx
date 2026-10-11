import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import * as authService from "../services/authService";
import { setSessionExpiredHandler, setAccessToken } from "../lib/http/client";

export const AuthContext = createContext({
  user: null,
  isAuthenticated: false,
  isAdmin: false,
  loading: true,
  login: async () => {},
  register: async () => {},
  loginWithGoogle: () => {},
  logout: async () => {},
});

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } finally {
      localStorage.removeItem("user");
      setUser(null);
    }
  }, []);

  // Set the session expired callback so 401 refresh failure updates auth state
  useEffect(() => {
    setSessionExpiredHandler(() => {
      localStorage.removeItem("user");
      setUser(null);
    });
  }, []);

  // Boot check: attempt refresh via HttpOnly cookie or read localStorage user
  useEffect(() => {
    let isMounted = true;

    async function initAuth() {
      try {
        const refreshRes = await authService.refresh();
        if (!isMounted) return;

        // Try getting full user profile
        try {
          const meRes = await authService.me();
          if (isMounted) {
            setUser({
              id: meRes.user_id,
              name: meRes.name,
              email: meRes.email,
              role: meRes.role,
            });
          }
        } catch {
          if (isMounted) {
            setUser({
              id: refreshRes.user_id,
              role: refreshRes.role,
            });
          }
        }
      } catch (err) {
        // Fallback to localStorage (e.g. Google OAuth user)
        if (isMounted) {
          try {
            const savedUser = localStorage.getItem("user");
            if (savedUser) {
              const parsed = JSON.parse(savedUser);
              setUser(parsed);
            } else {
              setUser(null);
              setAccessToken(null);
            }
          } catch {
            setUser(null);
            setAccessToken(null);
          }
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    initAuth();

    return () => {
      isMounted = false;
    };
  }, []);

  const loginWithGoogle = useCallback((googleUserData) => {
    localStorage.setItem("user", JSON.stringify(googleUserData));
    setUser(googleUserData);
  }, []);

  const login = useCallback(async (credentials) => {
    const res = await authService.login(credentials);
    try {
      const meRes = await authService.me();
      const userData = {
        id: meRes.user_id,
        name: meRes.name,
        email: meRes.email,
        role: meRes.role,
      };
      localStorage.setItem("user", JSON.stringify(userData));
      setUser(userData);
      return userData;
    } catch {
      const userData = {
        id: res.user_id,
        role: res.role,
      };
      localStorage.setItem("user", JSON.stringify(userData));
      setUser(userData);
      return userData;
    }
  }, []);

  const register = useCallback(async (data) => {
    const res = await authService.register(data);
    try {
      const meRes = await authService.me();
      const userData = {
        id: meRes.user_id,
        name: meRes.name,
        email: meRes.email,
        role: meRes.role,
      };
      localStorage.setItem("user", JSON.stringify(userData));
      setUser(userData);
      return userData;
    } catch {
      const userData = {
        id: res.user_id,
        role: res.role,
      };
      localStorage.setItem("user", JSON.stringify(userData));
      setUser(userData);
      return userData;
    }
  }, []);

  const value = {
    user,
    isAuthenticated: Boolean(user),
    isAdmin: user?.role === "ADMIN",
    loading,
    login,
    register,
    loginWithGoogle,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth() {
  return useContext(AuthContext);
}

export default AuthContext;
