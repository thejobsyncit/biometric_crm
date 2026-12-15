"use client";

import { FormEvent, useState } from "react";

export default function LoginPage() {
  const [employeeCode, setEmployeeCode] = useState("");
  const [password, setPassword] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    // Backend authentication சேர்த்த பிறகு இங்கே API call வரும்.
    console.log({ employeeCode, password });
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-100 px-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md space-y-5 rounded-xl bg-white p-8 shadow-lg"
      >
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gray-900">
            Biometric CRM
          </h1>
          <p className="mt-2 text-sm text-gray-600">
            Sign in with your employee credentials
          </p>
        </div>

        <div>
          <label
            htmlFor="employeeCode"
            className="mb-1 block text-sm font-medium text-gray-700"
          >
            Employee code or email
          </label>
          <input
            id="employeeCode"
            name="employeeCode"
            type="text"
            autoComplete="username"
            required
            value={employeeCode}
            onChange={(event) => setEmployeeCode(event.target.value)}
            placeholder="EMP-0001 or name@example.com"
            className="w-full rounded-md border border-gray-300 px-3 py-2 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
          />
        </div>

        <div>
          <label
            htmlFor="password"
            className="mb-1 block text-sm font-medium text-gray-700"
          >
            Password
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Enter your password"
            className="w-full rounded-md border border-gray-300 px-3 py-2 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
          />
        </div>

        <button
          type="submit"
          className="w-full rounded-md bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800"
        >
          Sign in
        </button>
      </form>
    </main>
  );
}