import React from "react";
import { useSearchParams } from "react-router-dom";
import { safeReturnTo } from "../utils/authDestination";
import SetPassword from "../components/SetPassword";
import axios from "../utils/axiosInstance";
import Background from "../backgrounds/Background";

const SetPasswordRoute = () => {
  const [urlParams] = useSearchParams();

  const handleSetPassword = async (password) => {
    const email = urlParams.get("email");

    const response = await axios.post("/auth/set-password", {
      email,
      password,
    });

    const { token, refreshToken } = response.data;
    localStorage.setItem("token", token);
    localStorage.setItem("refreshToken", refreshToken);
    window.location.replace(safeReturnTo(urlParams.get("returnTo")) ?? "/");
  };

  return (
    <>
      <Background image_path={"/login_signup.svg"} />
      <div className="set-password-page">
        <SetPassword onSubmit={handleSetPassword} />
      </div>
    </>
  );
};

export default SetPasswordRoute;
