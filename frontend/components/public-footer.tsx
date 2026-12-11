"use client";

import { Col, Divider, Flex, Row, Typography } from "antd";
import {
  EnvironmentOutlined,
  GlobalOutlined,
  MailOutlined,
  PhoneOutlined,
} from "@ant-design/icons";
import { useApp } from "@/lib/app-context";
import { BRAND } from "@/lib/site";
import SocialLinks from "@/components/social-links";

/** Simple TripAdvisor-style binoculars mark (no brand asset dependency). */
function TripadvisorIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      aria-hidden="true"
      focusable="false"
      style={{ marginRight: 6, verticalAlign: "-0.125em" }}
    >
      <circle cx="7.2" cy="12" r="3.3" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="16.8" cy="12" r="3.3" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="7.2" cy="12" r="1.1" fill="currentColor" />
      <circle cx="16.8" cy="12" r="1.1" fill="currentColor" />
      <path d="M10.5 12h3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/**
 * The public website footer: company branding, NAP details, quick links and
 * the TripAdvisor link. Used on the homepage, tour list and tour detail pages.
 */
export default function PublicFooter() {
  const { company } = useApp();
  const brandName = company?.name?.trim() || company?.shortName?.trim() || BRAND;
  const address = company?.address?.trim();
  const phone = company?.phone?.trim();
  const email = company?.email?.trim();
  const website = company?.website?.trim();
  const tripadvisorUrl = company?.tripadvisorUrl?.trim();
  const logo = company?.logoUrl?.trim();

  return (
    <footer className="public-footer">
      <div className="public-footer-inner">
        <Row gutter={[32, 24]}>
          <Col xs={24} md={tripadvisorUrl ? 10 : 12}>
            <Flex vertical gap={10}>
              <Flex align="center" gap={10} wrap>
                {logo && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="public-footer-logo" src={logo} alt={brandName} loading="lazy" decoding="async" />
                )}
                <Typography.Text strong style={{ fontSize: 17 }}>
                  {brandName}
                </Typography.Text>
              </Flex>
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                Day trips, cruises and private experiences across Vietnam.
              </Typography.Text>
              <SocialLinks company={company} />
              {address && (
                <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                  <EnvironmentOutlined style={{ marginRight: 6 }} />
                  {address}
                </Typography.Text>
              )}
            </Flex>
          </Col>

          <Col xs={24} sm={12} md={tripadvisorUrl ? 7 : 12}>
            <Typography.Text strong className="public-footer-heading">
              Contact
            </Typography.Text>
            <Flex vertical gap={8} style={{ fontSize: 13 }}>
              {phone && (
                <a href={`tel:${phone.replace(/[^\d+]/g, "")}`}>
                  <PhoneOutlined style={{ marginRight: 6 }} />
                  {phone}
                </a>
              )}
              {email && (
                <a href={`mailto:${email}`}>
                  <MailOutlined style={{ marginRight: 6 }} />
                  {email}
                </a>
              )}
              {website && (
                <a href={website} target="_blank" rel="noopener noreferrer">
                  <GlobalOutlined style={{ marginRight: 6 }} />
                  {website.replace(/^https?:\/\//, "")}
                </a>
              )}
              {!phone && !email && !website && (
                <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                  Contact details will appear here.
                </Typography.Text>
              )}
            </Flex>
          </Col>

          {tripadvisorUrl && (
            <Col xs={24} sm={12} md={7}>
              <Typography.Text strong className="public-footer-heading">
                Explore
              </Typography.Text>
              <Flex vertical gap={8} style={{ fontSize: 13 }}>
                <a href={tripadvisorUrl} target="_blank" rel="noopener noreferrer">
                  <TripadvisorIcon />
                  Read reviews on Tripadvisor
                </a>
              </Flex>
            </Col>
          )}
        </Row>

        <Divider style={{ margin: "22px 0 14px" }} />

        <Flex justify="center" align="center">
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            © {new Date().getFullYear()} {brandName}. All rights reserved.
          </Typography.Text>
        </Flex>
      </div>
    </footer>
  );
}
