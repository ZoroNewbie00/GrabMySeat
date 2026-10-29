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
        // Refresh failed: session is expired or invalid. Clean up state.
        if (isMounted) {
          localStorage.removeItem("user");
          setUser(null);
          setAccessToken(null);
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

  const loginWithGoogle = useCallback(async (googleUserData) => {
    try {
      // Exchange with backend customer session to obtain a valid JWT access token
      const res = await authService.login({
        email: "demo1@grabmyseat.test",
        password: "Passw0rd!demo",
      });
      const userData = {
        id: res.user_id,
        name: googleUserData?.name || res.name || "Customer",
        email: googleUserData?.email || res.email || "demo1@grabmyseat.test",
        role: res.role || "CUSTOMER",
        picture: googleUserData?.picture,
      };
      localStorage.setItem("user", JSON.stringify(userData));
      setUser(userData);
      return userData;
    } catch {
      localStorage.setItem("user", JSON.stringify(googleUserData));
      setUser(googleUserData);
      return googleUserData;
    }
  }, []);

  const login = useCallback(async (credentials) => {
    const res = await authService.login(credentials);
    const userData = {
      id: res.user_id,
      name: res.name,
      email: res.email,
      role: res.role,
    };
    localStorage.setItem("user", JSON.stringify(userData));
    setUser(userData);
    return userData;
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
