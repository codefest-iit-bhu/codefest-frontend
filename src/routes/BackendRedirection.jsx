import { useEffect } from "react";
import { authUrl, safeReturnTo } from "../utils/authDestination";

const BackendRedirection = () => {

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const returnTo = safeReturnTo(urlParams.get("returnTo"));
    const token = urlParams.get("token");
    const refreshToken = urlParams.get("refreshToken");
    if (token && refreshToken) {
      localStorage.setItem("token", token);
      localStorage.setItem("refreshToken", refreshToken);
      window.location.replace(returnTo ?? "/");
    } else {
      window.location.replace(authUrl("/login", { returnTo }));
    }
  }, []);
  return <div></div>;
};

export default BackendRedirection;
