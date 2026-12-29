import axiosLib from "axios";
import toast from "react-hot-toast";
import { loginUrlFor } from "./authDestination";

const axios = axiosLib.create({
  baseURL: import.meta.env.VITE_BACKEND_URL + "/api/v1",
  timeout: 180000,
  headers: {
    "Content-Type": "application/json",
  },
});

axios.interceptors.response.use(
  (response) => {
    return response;
  },
  async (error) => {
    let error_message = "";
    const originalRequest = error.config;
    if (error.response) {
      const { status, data } = error.response;
      const isRefreshRequest = originalRequest?.url === "/auth/refresh-token";
      const invalidAccess = status === 401 && data?.error === "Invalid JWT Token";
      const invalidRefresh = status === 401 && data?.error === "Invalid Refresh Token";

      if (invalidAccess && originalRequest && !originalRequest._retry && !isRefreshRequest) {
        const refreshToken = localStorage.getItem("refreshToken");
        if (refreshToken) {
          originalRequest._retry = true;
          const response = await axios.get("/auth/refresh-token", {
            headers: { "X-Refresh-Token": refreshToken },
          });
          const { token } = response.data;
          localStorage.setItem("token", token);
          originalRequest.headers["Authorization"] = `Bearer ${token}`;
          return axios(originalRequest);
        }
      }

      if (invalidRefresh || invalidAccess) {
        if (localStorage.getItem("token") || localStorage.getItem("refreshToken")) {
          localStorage.removeItem("token");
          localStorage.removeItem("refreshToken");
          toast.error("Your session has expired");
          const { location } = window;
          const login = loginUrlFor(location);
          if (login !== location.pathname + location.search) location.replace(login);
        }
        return Promise.reject(error);
      }

      console.error("Error response:", error.response.data);
      error_message =
        error.response.data.error || "An unexpected error occurred";
    } else {
      console.error("Error:", error.message);
      error_message = error.message;
    }
    if (!originalRequest?.suppressErrorToast) {
      toast.error(error_message);
    }
    return Promise.reject(error);
  }
);

export default axios;
