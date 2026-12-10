"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Avatar, Button, Dropdown, Flex, Typography } from "antd";
import {
  CompassOutlined,
  DashboardOutlined,
  LoginOutlined,
  LogoutOutlined,
  ScheduleOutlined,
  UserOutlined,
} from "@ant-design/icons";
import { getDefaultRoute, useApp } from "@/lib/app-context";
import { BRAND } from "@/lib/site";
import { roleStatusLabel } from "@/lib/user-labels";
import PublicContactDock from "@/components/public-contact-dock";
import HeaderClock from "@/components/header-clock";

export default function PublicHeader() {
  const router = useRouter();
  const { user, company, loading: authLoading, logout } = useApp();
  const brandShort = company?.shortName?.trim() ?? "";
  const brandLogo = company?.logoUrl?.trim() || null;
  const brandLabel = brandShort || company?.name?.trim() || BRAND;
  const brandText = brandShort || BRAND;
  // Logo-first branding: when a logo is uploaded and no short name is set,
  // show the logo on its own instead of the default fallback name.
  const showBrandText = Boolean(brandShort) || !brandLogo;

  return (
    <>
      <Flex
        justify="space-between"
        align="center"
        className="ph-header"
        style={{
          padding:
            "clamp(10px, 1.2vw, 14px) clamp(14px, 2vw, 20px)",
        }}
      >
      <Link
        href="/"
        aria-label={`${brandLabel} — home`}
        style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}
      >
        {brandLogo ? (
          <img
            className="ph-logo"
            src={brandLogo}
            alt={brandLabel}
            loading="eager"
            fetchPriority="high"
            decoding="async"
            style={{
              width: "auto",
              objectFit: "contain",
              borderRadius: 8,
              display: "block",
            }}
          />
        ) : (
          <span
            style={{
              display: "inline-flex",
              width: 38,
              height: 38,
              borderRadius: 12,
              alignItems: "center",
              justifyContent: "center",
              fontSize: 20,
              color: "#062A30",
              background: "linear-gradient(135deg, #22D3EE, #3B82F6)",
              flexShrink: 0,
            }}
          >
            <CompassOutlined />
          </span>
        )}
        {showBrandText && (
          <Typography.Title
            level={4}
            ellipsis={{ tooltip: brandText }}
            style={{
              margin: 0,
              color: "var(--ant-color-text)",
              fontSize: 20,
              fontWeight: 700,
              minWidth: 0,
              maxWidth: "min(52vw, 360px)",
            }}
          >
            {brandText}
          </Typography.Title>
        )}
      </Link>
      <Flex gap={12} align="center">
        <span className="ph-clock">
          <HeaderClock compact zoneLabel="HCM" />
        </span>
        {user ? (
          <>
            {user.role === "TOURIST" ? (
              <Button
                type="primary"
                icon={<ScheduleOutlined />}
                className="ph-action-btn"
                title="My bookings"
                onClick={() => router.push("/my-bookings")}
              >
                <span className="ph-action-label">My bookings</span>
              </Button>
            ) : (
              <Button
                type="primary"
                icon={<DashboardOutlined />}
                className="ph-action-btn"
                title="Dashboard"
                onClick={() => router.push(getDefaultRoute(user.role))}
              >
                <span className="ph-action-label">Dashboard</span>
              </Button>
            )}
            <Dropdown
              trigger={["click"]}
              menu={{
                items: [
                  {
                    key: "profile",
                    icon: <UserOutlined />,
                    label: "Profile",
                    onClick: () => router.push("/profile"),
                  },
                  { type: "divider" },
                  {
                    key: "logout",
                    icon: <LogoutOutlined />,
                    label: "Logout",
                    danger: true,
                    onClick: logout,
                  },
                ],
              }}
            >
              <Flex align="center" gap={8} style={{ cursor: "pointer", padding: "4px 8px", borderRadius: 999 }}>
                <Avatar size="small" src={user.avatarUrl || undefined} icon={<UserOutlined />} />
                <Flex vertical gap={0} className="ph-user-meta" style={{ maxWidth: 180, minWidth: 0 }}>
                  <Typography.Text strong ellipsis style={{ lineHeight: 1.2 }}>
                    {user.name ?? user.email}
                  </Typography.Text>
                  <Typography.Text type="secondary" style={{ fontSize: 11, lineHeight: 1.2 }}>
                    {roleStatusLabel(user)}
                  </Typography.Text>
                </Flex>
              </Flex>
            </Dropdown>
          </>
        ) : (
          <Button
            icon={<LoginOutlined />}
            className="ph-action-btn"
            title="Sign in"
            loading={authLoading}
            onClick={() => router.push("/login")}
          >
            <span className="ph-action-label">Sign in</span>
          </Button>
        )}
      </Flex>
      </Flex>
      <PublicContactDock />
    </>
  );
}
