"use client";

import { Card, Flex, Typography } from "antd";
import { PictureOutlined } from "@ant-design/icons";
import BannerManager from "@/components/banner-manager";
import { useApp } from "@/lib/app-context";

export default function WebsiteBannersPage() {
  const { hasPermission } = useApp();
  const canManage = hasPermission("company.update");

  return (
    <div style={{ maxWidth: 1040, margin: "0 auto" }}>
      <Card
        variant="borderless"
        title={
          <Flex align="center" gap={8}>
            <PictureOutlined />
            <span>Website banners</span>
          </Flex>
        }
        extra={
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            The big pictures above the tour filters on the homepage
          </Typography.Text>
        }
      >
        {canManage ? (
          <BannerManager />
        ) : (
          <Typography.Text type="secondary">
            You do not have permission to manage website banners.
          </Typography.Text>
        )}
      </Card>
    </div>
  );
}
